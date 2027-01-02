import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { Modules } from "@medusajs/framework/utils";
import {
  createStep,
  createWorkflow,
  type StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import { createUserAccountWorkflow } from "@medusajs/medusa/core-flows";
import runSchedule from "medusa-plugin-storefront-studio/jobs/storefront-studio-schedule";
import {
  storefrontStudioChangeEndWorkflow,
  storefrontStudioPublishEntryWorkflow,
  storefrontStudioUnpublishEntryWorkflow,
} from "medusa-plugin-storefront-studio/workflows";

jest.setTimeout(120 * 1000);

const URL = "/admin/content/entries";

let meanwhile: () => Promise<unknown> = async () => undefined;

const failStep = createStep(
  "test-fail-end",
  async (): Promise<StepResponse<null>> => {
    await meanwhile();
    throw new Error("A later step");
  },
);

const failingEndWorkflow = createWorkflow(
  "failing-end",
  function (input: { id: string; ends_at: string | null }) {
    storefrontStudioChangeEndWorkflow.runAsStep({ input });
    failStep();
    return new WorkflowResponse(null);
  },
);

const failingPublishWorkflow = createWorkflow(
  "failing-publish-with-end",
  function (input: {
    id: string;
    revision: number;
    user_id: string | null;
    ends_at: string | null;
  }) {
    storefrontStudioPublishEntryWorkflow.runAsStep({ input });
    failStep();
    return new WorkflowResponse(null);
  },
);

medusaIntegrationTestRunner({
  testSuite: ({ api, dbConnection, getContainer }) => {
    type Config = { headers: Record<string, string> };
    type Row = Record<string, any>;
    let anna: Config;

    const HOUR = 60 * 60 * 1000;
    /** A time in so many hours, or that long ago. */
    const inHours = (hours: number) =>
      new Date(Date.now() + hours * HOUR).toISOString();

    const signIn = async (first_name: string) => {
      const email = `${first_name.toLowerCase()}@example.com`;
      const password = "supersecret";
      const { authIdentity } = await getContainer()
        .resolve(Modules.AUTH)
        .register("emailpass", { body: { email, password } });
      await createUserAccountWorkflow(getContainer()).run({
        input: {
          authIdentityId: authIdentity!.id,
          userData: { email, first_name },
        },
      });
      const { data } = await api.post("/auth/user/emailpass", {
        email,
        password,
      });
      return { headers: { authorization: `Bearer ${data.token}` } };
    };

    /** The answer to a request, also when it is an error. */
    const get = async (path: string, config: object = anna) =>
      await api.get(`${URL}${path}`, config).catch(({ response }) => response);
    const post = async (path: string, body: object, config: object = anna) =>
      await api
        .post(`${URL}${path}`, body, config)
        .catch(({ response }) => response);
    const remove = async (path: string, config: object = anna) =>
      await api
        .delete(`${URL}${path}`, config)
        .catch(({ response }) => response);
    /** The entry in the answer to a change that has to work. */
    const change = async (path: string, body: object): Promise<Row> => {
      const { status, data } = await post(path, body);
      expect({ status, data }).toMatchObject({ status: 200 });
      return data.entry;
    };

    const create = async (body: object = {}) =>
      await change("", { type: "page", ...body });
    const publish = async (id: string, revision = 1, more: object = {}) =>
      await change(`/${id}/publish`, { revision, ...more });
    const createLive = async (title: string, slug: string, more: object = {}) =>
      await publish((await create({ title, slug })).id, 1, more);
    const save = async (id: string, revision: number, content: object) =>
      await change(`/${id}`, { revision, ...content });
    const schedule = async (id: string, body: object) =>
      await change(`/${id}/schedule`, body);
    const read = async (id: string): Promise<Row> =>
      (await get(`/${id}`)).data.entry;
    const versions = async (id: string, status?: string): Promise<Row[]> => {
      const { rows } = await dbConnection.raw(
        `select * from storefront_studio_entry_version
         where entry_id = ? ${status ? "and status = ?" : ""}
         order by created_at, id`,
        status ? [id, status] : [id],
      );
      return rows;
    };

    /** Moves the times of an entry, as if they had come. */
    const letCome = async (
      id: string,
      column: "starts_at" | "ends_at",
      minutes = 1,
    ) =>
      await dbConnection.raw(
        `update storefront_studio_entry_version
         set ?? = now() - make_interval(mins => ?)
         where entry_id = ? and ?? is not null`,
        [column, minutes, id, column],
      );
    const run = async () => await runSchedule(getContainer());
    const notifications = async (id: string): Promise<Row[]> =>
      await getContainer()
        .resolve(Modules.NOTIFICATION)
        .listNotifications({ channel: "feed", resource_id: id });

    const place = async (entry_id: string) =>
      await api
        .post(
          "/admin/content/placements",
          { role: "homepage", sales_channel_id: null, entry_id },
          anna,
        )
        .catch(({ response }) => response);

    beforeEach(async () => {
      anna = await signIn("Anna");
      meanwhile = async () => undefined;
    });

    it("takes a page offline when its end has come", async () => {
      const ends_at = inHours(1);
      const { id, ...live } = await createLive("Sale", "sale", { ends_at });
      expect(live).toMatchObject({ status: "published", ends_at });
      const open = await createLive("Open", "open");

      await run();
      expect((await read(id)).status).toBe("published");

      await letCome(id, "ends_at");
      await Promise.all([run(), run()]);

      expect(await read(id)).toMatchObject({
        status: "draft",
        live: null,
        ends_at: null,
        end_refusal: null,
        old_addresses: [{ slug: "sale" }],
      });
      expect((await get(`/${id}/versions`)).data.count).toBe(1);
      expect((await read(open.id)).status).toBe("published");

      // The old end does not count for a new publish.
      expect((await publish(id)).ends_at).toBeNull();
      await run();
      expect((await read(id)).status).toBe("published");
    });

    it("keeps the end in a publish that does not name it", async () => {
      const ends_at = inHours(1);
      const { id } = await createLive("Sale", "sale", { ends_at });
      await save(id, 1, { title: "Sales", slug: "sale" });

      expect((await publish(id, 2)).ends_at).toBe(ends_at);
      expect((await read(id)).ends_at).toBe(ends_at);
      expect((await publish(id, 2, { ends_at: null })).ends_at).toBeNull();
    });

    it("is changed without a publish, and taken away", async () => {
      const { id } = await createLive("Sale", "sale");
      const ends_at = inHours(1);

      const entry = await change(`/${id}/end`, { ends_at });

      expect(entry).toMatchObject({ status: "published", ends_at });
      expect(await read(id)).toEqual(entry);
      expect((await get(`/${id}/versions`)).data.count).toBe(1);
      expect(
        (await change(`/${id}/end`, { ends_at: null })).ends_at,
      ).toBeNull();
    });

    it("has to be in the future, and after the start", async () => {
      const { id } = await createLive("Sale", "sale");
      const past = { ends_at: inHours(-1) };

      for (const answer of [
        await post(`/${id}/end`, past),
        await post(`/${id}/publish`, { revision: 1, ...past }),
        await post(`/${id}/schedule`, {
          revision: 1,
          starts_at: inHours(1),
          ...past,
        }),
      ]) {
        expect(answer.status).toBe(400);
        expect(answer.data.errors).toMatchObject([
          { path: "ends_at", code: "not_in_future" },
        ]);
      }
      const { data } = await post(`/${id}/schedule`, {
        revision: 1,
        starts_at: inHours(2),
        ends_at: inHours(1),
      });
      expect(data.errors).toMatchObject([
        { path: "ends_at", code: "ends_before_start" },
      ]);
      expect((await post(`/${id}/end`, {})).status).toBe(400);
      expect(
        (await post(`/${id}/end`, { ends_at: inHours(1) }, {})).status,
      ).toBe(401);
    });

    it("is only for what is live", async () => {
      const { id } = await create({ title: "Sale", slug: "sale" });

      const { status } = await post(`/${id}/end`, { ends_at: inHours(1) });

      expect(status).toBe(400);
    });

    it("lets a page end, and come back with its schedule", async () => {
      const { id } = await createLive("Sale", "sale", { ends_at: inHours(1) });
      const ends_at = inHours(9);
      const scheduled = await schedule(id, {
        revision: 1,
        starts_at: inHours(5),
        ends_at,
      });
      await dbConnection.raw(
        `update storefront_studio_entry_version set ends_at = now()
         where entry_id = ? and status = 'published'`,
        [id],
      );

      await run();
      expect(await read(id)).toMatchObject({
        status: "draft",
        scheduled: scheduled.scheduled,
      });

      await letCome(id, "starts_at");
      await run();
      expect(await read(id)).toMatchObject({ status: "published", ends_at });
    });

    it("keeps the end of what is live in a schedule before it", async () => {
      const ends_at = inHours(5);
      const { id } = await createLive("Sale", "sale", { ends_at });

      const before = await schedule(id, { revision: 1, starts_at: inHours(1) });
      expect(before.scheduled.ends_at).toBe(ends_at);

      await remove(`/${id}/schedule`);
      const after = await schedule(id, { revision: 1, starts_at: inHours(6) });
      expect(after.scheduled.ends_at).toBeNull();
    });

    it("does not keep an end that has passed in a new time", async () => {
      const { id } = await create({ title: "Sale", slug: "sale" });
      await schedule(id, {
        revision: 1,
        starts_at: inHours(1),
        ends_at: inHours(2),
      });
      await letCome(id, "ends_at");

      const { scheduled } = await schedule(id, { starts_at: inHours(3) });

      expect(scheduled.ends_at).toBeNull();
    });

    it("hands an address over at one time", async () => {
      const at = new Date(Date.now() - 60 * 1000);
      const next = await create({ title: "Next", slug: "sale" });
      await schedule(next.id, { revision: 1, starts_at: inHours(2) });
      const old = await createLive("Old", "sale", { ends_at: inHours(2) });
      await dbConnection.raw(
        `update storefront_studio_entry_version
         set starts_at = case when status = 'scheduled' then ?::timestamptz end,
           ends_at = case when status = 'published' then ?::timestamptz end
         where entry_id in (?, ?)`,
        [at, at, old.id, next.id],
      );

      await run();

      expect((await read(old.id)).live).toBeNull();
      expect((await read(next.id)).live).toMatchObject({ slug: "sale" });
    });

    it("ends in the same run when the start was late", async () => {
      const { id } = await create({ title: "Sale", slug: "sale" });
      await schedule(id, {
        revision: 1,
        starts_at: inHours(1),
        ends_at: inHours(2),
      });
      await letCome(id, "starts_at", 120);
      await letCome(id, "ends_at", 60);

      await run();

      expect(await read(id)).toMatchObject({
        status: "draft",
        scheduled: null,
      });
      expect((await get(`/${id}/versions`)).data.count).toBe(1);
    });

    describe("where nothing may go offline", () => {
      it("is refused for a homepage", async () => {
        const { id } = await createLive("Home", "home");
        expect((await place(id)).status).toBe(200);
        const ends_at = inHours(5);

        for (const [path, body] of [
          ["end", { ends_at }],
          ["publish", { revision: 1, ends_at }],
          ["schedule", { revision: 1, starts_at: inHours(1), ends_at }],
        ] as const) {
          const { status, data } = await post(`/${id}/${path}`, body);
          expect(status).toBe(400);
          expect(data).toMatchObject({
            code: "entry_in_use",
            placements: [{ role: "homepage" }],
          });
        }
        expect(await read(id)).toMatchObject({
          ends_at: null,
          scheduled: null,
        });
      });

      it("keeps a page with an end from becoming the homepage", async () => {
        const { id } = await createLive("Sale", "sale", {
          ends_at: inHours(5),
        });
        expect((await place(id)).status).toBe(400);

        await change(`/${id}/end`, { ends_at: null });
        await schedule(id, {
          revision: 1,
          starts_at: inHours(1),
          ends_at: inHours(5),
        });
        expect((await place(id)).status).toBe(400);

        await schedule(id, { starts_at: inHours(1), ends_at: null });
        expect((await place(id)).status).toBe(200);
      });

      it("is refused for settings, which can go live at a time", async () => {
        const { id } = await change("", { type: "settings" });
        await save(id, 1, { fields: { site_name: "Towels" } });
        const starts_at = inHours(1);

        const { status, data } = await post(`/${id}/schedule`, {
          revision: 2,
          starts_at,
          ends_at: inHours(5),
        });
        expect(status).toBe(400);
        expect(data.message).toBe(
          "Content of this type cannot be taken offline.",
        );

        await schedule(id, { revision: 2, starts_at });
        await letCome(id, "starts_at");
        await run();
        expect((await read(id)).status).toBe("published");
      });

      it("stays live, with the reason, when it is in use after all", async () => {
        const { id } = await createLive("Sale", "sale");
        await place(id);
        await dbConnection.raw(
          `update storefront_studio_entry_version set ends_at = now()
           where entry_id = ? and status = 'published'`,
          [id],
        );

        await run();
        await run();

        expect(await read(id)).toMatchObject({
          status: "published",
          end_refusal: { code: "entry_in_use" },
        });
        expect(await notifications(id)).toMatchObject([
          { data: { title: "“Sale” is still live" } },
        ]);
        expect(await change(`/${id}/end`, { ends_at: null })).toMatchObject({
          ends_at: null,
          end_refusal: null,
        });
      });
    });

    it("is not ended by a server that looked before it was changed", async () => {
      const { id } = await createLive("Sale", "sale", { ends_at: inHours(1) });

      await expect(
        storefrontStudioUnpublishEntryWorkflow(getContainer()).run({
          input: { id, is_end: true },
        }),
      ).rejects.toMatchObject({ code: "schedule_changed" });

      expect((await read(id)).status).toBe("published");
    });

    it("keeps an end that was chosen during a publish that is undone", async () => {
      const { id } = await createLive("Sale", "sale", { ends_at: inHours(1) });
      await save(id, 1, { title: "New sale", slug: "sale" });
      const fail = () =>
        failingPublishWorkflow(getContainer()).run({
          input: { id, revision: 2, user_id: null, ends_at: inHours(3) },
        });
      const before = await read(id);

      await expect(fail()).rejects.toMatchObject({ message: "A later step" });
      expect(await read(id)).toEqual(before);

      const chosen = inHours(4);
      meanwhile = async () => await change(`/${id}/end`, { ends_at: chosen });
      await expect(fail()).rejects.toMatchObject({ message: "A later step" });
      expect(await read(id)).toEqual({ ...before, ends_at: chosen });
    });

    it("is put back when a later step fails, unless it was changed since", async () => {
      const first = inHours(1);
      const { id } = await createLive("Sale", "sale", { ends_at: first });
      const fail = () =>
        failingEndWorkflow(getContainer()).run({
          input: { id, ends_at: inHours(3) },
        });

      await expect(fail()).rejects.toMatchObject({ message: "A later step" });
      expect((await read(id)).ends_at).toBe(first);

      const second = inHours(4);
      meanwhile = async () => await change(`/${id}/end`, { ends_at: second });
      await expect(fail()).rejects.toMatchObject({ message: "A later step" });
      expect((await read(id)).ends_at).toBe(second);
    });
  },
});
