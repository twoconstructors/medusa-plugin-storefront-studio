import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { Modules } from "@medusajs/framework/utils";
import { createUserAccountWorkflow } from "@medusajs/medusa/core-flows";
import {
  createStep,
  createWorkflow,
  type StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import runSchedule from "medusa-plugin-storefront-studio/jobs/storefront-studio-schedule";
import {
  EntryEvents,
  storefrontStudioPublishEntryWorkflow,
} from "medusa-plugin-storefront-studio/workflows";

jest.setTimeout(120 * 1000);

const URL = "/admin/content/entries";

const failStep = createStep(
  "test-fail-due",
  async (): Promise<StepResponse<null>> => {
    throw new Error("A later step");
  },
);

const failingPublishWorkflow = createWorkflow(
  "failing-publish-of-due",
  function (input: {
    id: string;
    revision: number;
    scheduled_id: string;
    user_id: string | null;
  }) {
    storefrontStudioPublishEntryWorkflow.runAsStep({ input });
    failStep();
    return new WorkflowResponse(null);
  },
);

storefrontStudioPublishEntryWorkflow.hooks.validate(async ({ content }) => {
  if (content.title === "Broken") {
    throw new Error("The store's own code is broken.");
  }
});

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

    let events: unknown[];
    const record = async ({ name, data }: { name: string; data: unknown }) => {
      events.push({ name, data });
    };
    const until = async (isDone: () => boolean) => {
      for (let tries = 0; tries < 100 && !isDone(); tries++) {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    };

    beforeEach(async () => {
      anna = await signIn("Anna");
      events = [];
      getContainer()
        .resolve(Modules.EVENT_BUS)
        .subscribe(EntryEvents.PUBLISHED, record, { subscriberId: "test-due" });
    });

    afterEach(() => {
      getContainer()
        .resolve(Modules.EVENT_BUS)
        .unsubscribe(EntryEvents.PUBLISHED, record, {
          subscriberId: "test-due",
        });
    });

    it("makes live what is due, as it was scheduled", async () => {
      const { id } = await createLive("Sale", "sale");
      await save(id, 1, { title: "Summer sale", slug: "summer-sale" });
      await schedule(id, { revision: 2, starts_at: inHours(1) });
      const saved = await save(id, 2, { title: "Half a sent", slug: "other" });
      const waiting = await createLive("Later", "later");
      await schedule(waiting.id, { revision: 1, starts_at: inHours(1) });
      await until(() => events.length === 2);
      events = [];
      await letCome(id, "starts_at");
      // The server's own job can have been first, so the status is not asked for.
      const starts_at = (await versions(id)).find(
        (row) => row.starts_at,
      )?.starts_at;

      await run();

      const entry = await read(id);
      expect(entry).toMatchObject({
        status: "changed",
        live: { title: "Summer sale", slug: "summer-sale" },
        scheduled: null,
        old_addresses: [{ slug: "sale" }],
      });
      expect(entry.draft).toEqual(saved.draft);
      expect((await get(`/${id}/versions/2`)).data.version).toMatchObject({
        title: "Summer sale",
        revision: 2,
        published_by: { name: "Anna" },
      });
      // The history tells which of them went live by themselves.
      expect((await get(`/${id}/versions`)).data.versions).toMatchObject([
        { number: 2, starts_at: new Date(starts_at).toISOString() },
        { number: 1, starts_at: null },
      ]);
      expect(await versions(id, "published")).toMatchObject([
        { number: 1, starts_at: null },
        { number: 2, starts_at },
      ]);
      expect((await read(waiting.id)).scheduled).not.toBeNull();
      await until(() => events.length === 1);
      expect(events).toMatchObject([
        {
          name: EntryEvents.PUBLISHED,
          data: { id, slug: "summer-sale", previous_slug: "sale" },
        },
      ]);
      expect(await notifications(id)).toEqual([]);
    });

    it("is published, and not changed, when the draft is still the same", async () => {
      const { id } = await create({ title: "Sale", slug: "sale" });
      await schedule(id, { revision: 1, starts_at: inHours(1) });
      await letCome(id, "starts_at");

      await run();

      expect(await read(id)).toMatchObject({
        status: "published",
        scheduled: null,
      });
    });

    it("does it once when two servers run it at once", async () => {
      const { id } = await create({ title: "Sale", slug: "sale" });
      await schedule(id, { revision: 1, starts_at: inHours(1) });
      await letCome(id, "starts_at");

      await Promise.all([run(), run(), run()]);

      expect(await versions(id, "published")).toHaveLength(1);
      expect(await read(id)).toMatchObject({
        status: "published",
        scheduled: null,
      });
      expect(await notifications(id)).toEqual([]);
    });

    it("does nothing with one that was changed or cancelled after it looked", async () => {
      const { id } = await create({ title: "Sale", slug: "sale" });
      const { scheduled } = await schedule(id, {
        revision: 1,
        starts_at: inHours(1),
      });
      await schedule(id, { starts_at: inHours(2) });

      await expect(
        storefrontStudioPublishEntryWorkflow(getContainer()).run({
          input: { id, revision: 1, scheduled_id: scheduled.id, user_id: null },
        }),
      ).rejects.toMatchObject({ code: "schedule_changed" });

      expect((await read(id)).live).toBeNull();
    });

    it("goes live late when no server ran at its time", async () => {
      const { id } = await create({ title: "Sale", slug: "sale" });
      await schedule(id, { revision: 1, starts_at: inHours(1) });
      await letCome(id, "starts_at", 3 * 24 * 60);

      await run();

      expect((await read(id)).status).toBe("published");
    });

    it("gives a post the day on which it was to go live, where the editor is", async () => {
      const { id } = await create({
        type: "post",
        title: "News",
        slug: "news",
      });
      await schedule(id, {
        revision: 1,
        starts_at: inHours(1),
        day: "2027-05-01",
      });
      expect((await read(id)).draft.fields.date).toBe("");
      await letCome(id, "starts_at");

      await run();

      expect(await read(id)).toMatchObject({
        status: "published",
        draft: { revision: 1, fields: { date: "2027-05-01" } },
      });
    });

    it("writes the translations that were scheduled to Medusa", async () => {
      const german = (value: string) => ({
        title: "Sale",
        slug: "sale",
        translations: { "de-DE": { title: { value } } },
      });
      const medusa = getContainer().resolve(Modules.TRANSLATION);
      const title = async (id: string) =>
        (await medusa.listTranslations({ reference_id: id })).map(
          ({ translations }) => translations.title,
        );
      const { id } = await create(german("Verkauf"));
      await publish(id);
      await save(id, 1, german("Ausverkauf"));
      await schedule(id, { revision: 2, starts_at: inHours(1) });
      await save(id, 2, german("Halb fer"));
      await letCome(id, "starts_at");

      await run();

      expect(await title(id)).toEqual(["Ausverkauf"]);
      expect(await read(id)).toMatchObject({
        status: "changed",
        medusa_edits: [],
        draft: { translations: { "de-DE": { title: { value: "Halb fer" } } } },
      });

      // An edit in Medusa that nobody has seen stops it, as it stops a publish.
      await save(id, 3, german("Räumung"));
      await schedule(id, { revision: 4, starts_at: inHours(1) });
      const [{ id: translationId }] = await medusa.listTranslations({
        reference_id: id,
      });
      await medusa.updateTranslations({
        id: translationId,
        translations: { title: "Von Hand" },
      });
      await letCome(id, "starts_at");
      await run();
      expect((await read(id)).scheduled.refusal.errors).toMatchObject([
        { code: "changed_in_medusa" },
      ]);
      expect(await title(id)).toEqual(["Von Hand"]);
    });

    it("uses up what it overwrites in Medusa in a draft that was saved since", async () => {
      const german = (value: string, replaces?: string) => ({
        title: "Sale",
        slug: "sale",
        translations: { "de-DE": { title: { value, replaces } } },
      });
      const medusa = getContainer().resolve(Modules.TRANSLATION);
      const { id } = await create(german("Verkauf"));
      await publish(id);
      const edit = async () => {
        const [row] = await medusa.listTranslations({ reference_id: id });
        await medusa.updateTranslations({
          id: row.id,
          translations: { title: "Von Hand" },
        });
      };
      await edit();
      await save(id, 1, german("Ausverkauf", "Von Hand"));
      const { scheduled } = await schedule(id, {
        revision: 2,
        starts_at: inHours(1),
      });
      const { draft } = await save(id, 2, german("Räumung", "Von Hand"));

      await expect(
        failingPublishWorkflow(getContainer()).run({
          input: { id, revision: 2, scheduled_id: scheduled.id, user_id: null },
        }),
      ).rejects.toMatchObject({ message: "A later step" });
      expect((await read(id)).draft).toEqual({
        ...draft,
        // Medusa moves it with each change of the row.
        saved_at: expect.any(String),
      });

      await letCome(id, "starts_at");
      await run();
      expect((await read(id)).draft.translations["de-DE"].title).toEqual({
        value: "Räumung",
        original: "Sale",
      });

      await edit();
      const { status, data } = await post(`/${id}/publish`, { revision: 3 });
      expect(status).toBe(400);
      expect(data.errors).toMatchObject([{ code: "changed_in_medusa" }]);
    });

    it("puts everything back when a later step fails", async () => {
      const { id } = await createLive("Sale", "sale");
      await save(id, 1, { title: "Summer sale", slug: "summer-sale" });
      const { scheduled } = await schedule(id, {
        revision: 2,
        starts_at: inHours(1),
        ends_at: inHours(2),
      });
      const before = await read(id);

      await expect(
        failingPublishWorkflow(getContainer()).run({
          input: { id, revision: 2, scheduled_id: scheduled.id, user_id: null },
        }),
      ).rejects.toMatchObject({ message: "A later step" });

      expect(await read(id)).toEqual(before);
    });

    it("leaves a date that was typed in the draft since", async () => {
      const { id } = await create({
        type: "post",
        title: "News",
        slug: "news",
      });
      await schedule(id, {
        revision: 1,
        starts_at: inHours(1),
        day: "2027-05-01",
      });
      await save(id, 1, {
        title: "News",
        slug: "news",
        fields: { date: "2027-06-06" },
      });
      await letCome(id, "starts_at");

      await run();

      const { version } = (await get(`/${id}/versions/1`)).data;
      expect(version.fields.date).toBe("2027-05-01");
      expect((await read(id)).draft.fields.date).toBe("2027-06-06");
    });

    describe("one that is refused", () => {
      it("keeps the reason, tells the admin and is not tried again", async () => {
        const { id } = await create({ title: "Sale", slug: "sale" });
        const before = await schedule(id, {
          revision: 1,
          starts_at: inHours(1),
        });
        const other = await createLive("Other", "sale");
        const next = await create({ title: "Next", slug: "next" });
        await schedule(next.id, { revision: 1, starts_at: inHours(1) });
        await letCome(id, "starts_at", 2);
        await letCome(next.id, "starts_at");

        await run();

        const entry = await read(id);
        expect(entry).toMatchObject({
          status: "draft",
          live: null,
          scheduled: {
            id: before.scheduled.id,
            refusal: {
              refused_at: expect.stringMatching(/^\d{4}-.*Z$/),
              code: "invalid_content",
              message: "The content has errors.",
              errors: [
                {
                  path: "slug",
                  code: "slug_in_use",
                  used_by: { id: other.id, title: "Other" },
                },
              ],
            },
          },
        });
        expect(await notifications(id)).toMatchObject([
          {
            template: "admin-ui",
            data: {
              title: "“Sale” was not published",
              description:
                'It was scheduled, and could not go live at its time. The address "sale" is already in use. Open it to change that, then schedule it again.',
            },
          },
        ]);
        // It does not stop the others.
        expect((await read(next.id)).status).toBe("published");

        await change(`/${other.id}/unpublish`, {});
        await run();
        expect(await read(id)).toEqual(entry);
        expect(await notifications(id)).toHaveLength(1);

        // A new time is a new try.
        expect(
          (await schedule(id, { starts_at: inHours(1) })).scheduled.refusal,
        ).toBeNull();
        await letCome(id, "starts_at");
        await run();
        expect((await read(id)).status).toBe("published");
      });

      it("tells the admin once when two servers run it at once", async () => {
        const { id } = await create({ title: "Sale", slug: "sale" });
        await schedule(id, { revision: 1, starts_at: inHours(1) });
        await createLive("Other", "sale");
        await letCome(id, "starts_at");

        await Promise.all([run(), run(), run()]);

        expect(await notifications(id)).toHaveLength(1);
      });

      it("is tried again for ten minutes when it was no refusal", async () => {
        const { id } = await create({ title: "Broken", slug: "sale" });
        await schedule(id, { revision: 1, starts_at: inHours(1) });
        // No server ran at its time, which is no reason not to try it again.
        await letCome(id, "starts_at", 30);

        await run();
        await run();
        expect((await read(id)).scheduled.refusal).toBeNull();
        expect(await notifications(id)).toEqual([]);

        const later = Date.now() + 11 * 60 * 1000;
        const now = jest.spyOn(Date, "now").mockReturnValue(later);
        try {
          await run();
        } finally {
          now.mockRestore();
        }
        expect((await read(id)).scheduled.refusal).toMatchObject({
          code: null,
          message: "Something failed. The server's log says what.",
          errors: [],
        });
        expect(await notifications(id)).toHaveLength(1);
      });

      it("is found in the list by its schedule, and by nothing else", async () => {
        const wait = { revision: 1, starts_at: inHours(1) };
        await create({ title: "Draft", slug: "draft" });
        await createLive("Live", "live");
        const waiting = await create({ title: "Waiting", slug: "waiting" });
        await schedule(waiting.id, wait);
        const again = await createLive("Again", "again");
        await save(again.id, 1, { title: "Again", slug: "again-2" });
        await schedule(again.id, { ...wait, revision: 2 });
        const refused = await create({ title: "Refused", slug: "taken" });
        await schedule(refused.id, wait);
        await createLive("Taken", "taken");
        await letCome(refused.id, "starts_at");
        await run();

        const found = async (...statuses: string[]) => {
          const query = statuses
            .map((status) => `status[]=${status}`)
            .join("&");
          const { data } = await get(`?${query}&order=title`);
          expect(data.count).toBe(data.entries.length);
          return data.entries.map(({ draft }: Row) => draft.title).sort();
        };
        expect(await found("draft")).toEqual(["Draft"]);
        expect(await found("published")).toEqual(["Live", "Taken"]);
        expect(await found("changed")).toEqual([]);
        expect(await found("scheduled")).toEqual(["Again", "Waiting"]);
        expect(await found("schedule_failed")).toEqual(["Refused"]);
        expect(await found("draft", "scheduled")).toEqual([
          "Again",
          "Draft",
          "Waiting",
        ]);
      });
    });
  },
});
