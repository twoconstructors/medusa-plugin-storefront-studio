/** What schedules, redirects and the products of live content do to each other. */
import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { Modules } from "@medusajs/framework/utils";
import {
  createApiKeysWorkflow,
  createSalesChannelsWorkflow,
  createUserAccountWorkflow,
  deleteProductsWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
} from "@medusajs/medusa/core-flows";
import runSchedule from "medusa-plugin-storefront-studio/jobs/storefront-studio-schedule";

jest.setTimeout(120 * 1000);

const ENTRIES = "/admin/content/entries";
const REDIRECTS = "/admin/content/redirects";

medusaIntegrationTestRunner({
  testSuite: ({ api, dbConnection, getContainer }) => {
    type Row = Record<string, any>;
    let admin: { headers: Record<string, string> };
    let storefront: { headers: Record<string, string> };
    let shirt: string;
    let cap: string;

    const inHours = (hours: number) =>
      new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();

    const change = async (path: string, body: object): Promise<Row> => {
      const { status, data } = await api
        .post(path, body, admin)
        .catch(({ response }: Row) => response);
      expect({ path, status, errors: data.errors }).toEqual({
        path,
        status: 200,
      });
      return data;
    };
    const create = async (slug: string, products: string[] = []) =>
      (
        await change(ENTRIES, {
          type: "page",
          title: slug,
          slug,
          blocks: products.length
            ? [{ type: "product_grid", fields: { products } }]
            : [],
        })
      ).entry as Row;
    const schedule = async ({ id, draft }: Row, more: object = {}) =>
      await change(`${ENTRIES}/${id}/schedule`, {
        revision: draft.revision,
        starts_at: inHours(1),
        ...more,
      });
    const redirect = async (path: string, to: object) =>
      (await change(REDIRECTS, { path, ...to })).redirect as Row;
    const toEntry = ({ id }: Row) => ({ reference: "page", reference_id: id });

    /** Lets the time of an entry come, and runs the job. */
    const letCome = async ({ id }: Row, column: "starts_at" | "ends_at") => {
      await dbConnection.raw(
        `update storefront_studio_entry_version set ?? = now() - interval '1 minute'
         where entry_id = ? and ?? is not null`,
        [column, id, column],
      );
      await runSchedule(getContainer());
    };

    /** Where a visitor of an address without a page is sent, or the status. */
    const sentTo = async (path: string) => {
      const { status, data } = await api
        .get(
          `/store/content/redirects?path=${encodeURIComponent(path)}`,
          storefront,
        )
        .catch(({ response }: Row) => response);
      return status === 200 ? data.redirect.url : status;
    };
    /** The products of a live page, or the status. */
    const shown = async (slug: string) => {
      const { status, data } = await api
        .get(`/store/content/entries/page/${slug}`, storefront)
        .catch(({ response }: Row) => response);
      return status === 200
        ? data.entry.blocks.flatMap(({ fields }: Row) =>
            fields.products.map(({ id }: Row) => id),
          )
        : status;
    };
    const rows = async () =>
      (
        await dbConnection.raw(
          "select product_id from storefront_studio_product_in_entry order by rank",
        )
      ).rows.map(({ product_id }: Row) => product_id);
    const hiddenBy = async ({ id }: Row) =>
      (await api.get(`${REDIRECTS}?limit=100`, admin)).data.redirects.find(
        (one: Row) => one.id === id,
      ).hidden_by;
    const deleteProduct = async (id: string) =>
      await deleteProductsWorkflow(getContainer()).run({
        input: { ids: [id] },
      });

    beforeEach(async () => {
      const container = getContainer();
      const { result: channels } = await createSalesChannelsWorkflow(
        container,
      ).run({ input: { salesChannelsData: [{ name: "Webshop" }] } });
      const { result: keys } = await createApiKeysWorkflow(container).run({
        input: {
          api_keys: [{ title: "Key", type: "publishable", created_by: "" }],
        },
      });
      await linkSalesChannelsToApiKeyWorkflow(container).run({
        input: { id: keys[0].id, add: [channels[0].id] },
      });
      storefront = { headers: { "x-publishable-api-key": keys[0].token } };

      const anna = { email: "anna@example.com", password: "supersecret" };
      const { authIdentity } = await container
        .resolve(Modules.AUTH)
        .register("emailpass", { body: anna });
      await createUserAccountWorkflow(container).run({
        input: {
          authIdentityId: authIdentity!.id,
          userData: { email: anna.email },
        },
      });
      const { data } = await api.post("/auth/user/emailpass", anna);
      admin = { headers: { authorization: `Bearer ${data.token}` } };

      const made = await container.resolve(Modules.PRODUCT).createProducts(
        ["Shirt", "Cap"].map((title) => ({
          title,
          status: "published" as const,
        })),
      );
      [shirt, cap] = ["Shirt", "Cap"].map(
        (title) => made.find((product) => product.title === title)!.id,
      );
    });

    it("a redirect and the products follow a page from its start to its end", async () => {
      const page = await create("summer", [cap, shirt]);
      await redirect("/old/summer.html?id=7", toEntry(page));
      await schedule(page, { ends_at: inHours(2) });
      expect(await sentTo("/old/summer.html?id=7")).toBe(404);
      expect(await rows()).toEqual([]);

      await letCome(page, "starts_at");
      expect(await shown("summer")).toEqual([cap, shirt]);
      expect(await rows()).toEqual([cap, shirt]);
      expect(await sentTo("/old/summer.html?id=7")).toBe("/summer");

      await deleteProduct(cap);
      // A subscriber takes it out.
      for (let tries = 0; tries < 100 && (await rows()).length > 1; tries++) {
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      expect(await shown("summer")).toEqual([shirt]);

      await letCome(page, "ends_at");
      expect(await shown("summer")).toBe(404);
      expect(await rows()).toEqual([]);
      expect(await sentTo("/old/summer.html?id=7")).toBe(404);
    });

    it("a product that is deleted before the start keeps the page offline, and says so", async () => {
      const page = await create("summer", [cap, shirt]);
      await schedule(page);
      await deleteProduct(cap);
      await letCome(page, "starts_at");

      expect(await shown("summer")).toBe(404);
      expect(await rows()).toEqual([]);
      const { entry } = (await api.get(`${ENTRIES}/${page.id}`, admin)).data;
      expect(entry.scheduled.refusal.errors).toMatchObject([
        { code: "unknown_product" },
      ]);
      expect(
        await getContainer()
          .resolve(Modules.NOTIFICATION)
          .listNotifications({ channel: "feed", resource_id: page.id }),
      ).toHaveLength(1);
    });

    it("a page that goes live at the address of a redirect hides it until its end", async () => {
      const typed = await redirect("/promo", { url: "/sale" });
      const page = await create("promo");
      await schedule(page, { ends_at: inHours(2) });
      expect(await hiddenBy(typed)).toBeNull();
      expect(await sentTo("/promo")).toBe("/sale");

      await letCome(page, "starts_at");
      expect(await hiddenBy(typed)).not.toBeNull();
      expect(await shown("promo")).toEqual([]);

      await letCome(page, "ends_at");
      expect(await hiddenBy(typed)).toBeNull();
      expect(await sentTo("/promo")).toBe("/sale");
    });

    it("a new address at a time leaves the old one, which a typed redirect can take", async () => {
      const page = await create("first");
      const { entry: live } = await change(`${ENTRIES}/${page.id}/publish`, {
        revision: 1,
      });
      await redirect("/short", toEntry(page));
      const { entry: saved } = await change(`${ENTRIES}/${page.id}`, {
        revision: live.draft.revision,
        title: "second",
        slug: "second",
      });
      await schedule(saved);
      expect(await sentTo("/short")).toBe("/first");

      await letCome(page, "starts_at");
      expect(await sentTo("/short")).toBe("/second");
      expect(await sentTo("/first")).toBe("/second");

      await redirect("/first", { url: "/elsewhere" });
      expect(await sentTo("/first")).toBe("/elsewhere");
    });
  },
});
