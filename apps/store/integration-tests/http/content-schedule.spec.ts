import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { Modules } from "@medusajs/framework/utils";
import {
  createStep,
  createWorkflow,
  type StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import { createUserAccountWorkflow } from "@medusajs/medusa/core-flows";
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "medusa-plugin-storefront-studio/modules/storefront-studio";
import {
  storefrontStudioCancelScheduleWorkflow,
  storefrontStudioPublishEntryWorkflow,
  storefrontStudioScheduleEntryWorkflow,
} from "medusa-plugin-storefront-studio/workflows";

jest.setTimeout(120 * 1000);

const URL = "/admin/content/entries";

/** What happens between a change and the later step that fails. */
let meanwhile: () => Promise<unknown> = async () => undefined;

const failStep = createStep(
  "test-fail-schedule",
  async (): Promise<StepResponse<null>> => {
    await meanwhile();
    throw new Error("A later step");
  },
);

const failingScheduleWorkflow = createWorkflow(
  "failing-schedule",
  function (input: { id: string; revision: number; starts_at: string }) {
    storefrontStudioScheduleEntryWorkflow.runAsStep({
      input: {
        id: input.id,
        revision: input.revision,
        starts_at: input.starts_at,
        user_id: null,
      },
    });
    failStep();
    return new WorkflowResponse(null);
  },
);

const failingCancelWorkflow = createWorkflow(
  "failing-cancel",
  function (input: { id: string }) {
    storefrontStudioCancelScheduleWorkflow.runAsStep({ input });
    failStep();
    return new WorkflowResponse(null);
  },
);

const failingPublishWorkflow = createWorkflow(
  "failing-publish-of-scheduled",
  function (input: { id: string; revision: number; user_id: string | null }) {
    storefrontStudioPublishEntryWorkflow.runAsStep({ input });
    failStep();
    return new WorkflowResponse(null);
  },
);

const validated: unknown[] = [];
storefrontStudioScheduleEntryWorkflow.hooks.validate(async (input) => {
  validated.push(input);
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

    beforeEach(async () => {
      anna = await signIn("Anna");
      validated.length = 0;
      meanwhile = async () => undefined;
    });

    it("answers 401 without an admin login, and 404 for an unknown entry", async () => {
      const { id } = await create({ title: "Sale", slug: "sale" });
      const body = { revision: 1, starts_at: inHours(1) };

      expect((await post(`/${id}/schedule`, body, {})).status).toBe(401);
      expect((await remove(`/${id}/schedule`, {})).status).toBe(401);
      expect((await post("/nope/schedule", body)).status).toBe(404);
      expect((await remove("/nope/schedule")).status).toBe(404);
      expect(await versions(id, "scheduled")).toEqual([]);
    });

    describe("scheduling", () => {
      it("keeps the draft for later and leaves what is live", async () => {
        const live = await createLive("Sale", "sale");
        const saved = await save(live.id, 1, {
          title: "Summer sale",
          slug: "sale",
        });
        const starts_at = inHours(2);
        const ends_at = inHours(48);

        const entry = await schedule(live.id, {
          revision: 2,
          starts_at,
          ends_at,
        });

        expect(entry).toEqual({
          ...saved,
          scheduled: {
            id: expect.stringMatching(/^sfver_/),
            revision: 2,
            starts_at,
            ends_at,
            scheduled_at: expect.stringMatching(/^\d{4}-.*Z$/),
            scheduled_by: { id: expect.any(String), name: "Anna" },
            refusal: null,
          },
        });
        expect(entry).toMatchObject({
          status: "changed",
          live: { title: "Sale", slug: "sale" },
          ends_at: null,
        });
        expect(await read(live.id)).toEqual(entry);
        const { data } = await get(`?id=${live.id}`);
        expect(data.entries[0].scheduled).toEqual(entry.scheduled);
        // It is no part of the history yet.
        expect((await get(`/${live.id}/versions`)).data.count).toBe(1);
        expect(validated).toMatchObject([
          { id: live.id, type: "page", starts_at, ends_at },
        ]);
      });

      it("leaves later edits of the draft out", async () => {
        const { id } = await create({ title: "Sale", slug: "sale" });
        await schedule(id, { revision: 1, starts_at: inHours(1) });

        const saved = await save(id, 1, { title: "Half a sent", slug: "sale" });

        expect(saved.scheduled.revision).toBe(1);
        expect(await versions(id, "scheduled")).toMatchObject([
          { title: "Sale", revision: 1, number: null },
        ]);
      });

      it("takes the place of the schedule before", async () => {
        const { id } = await create({ title: "Sale", slug: "sale" });
        const first = await schedule(id, {
          revision: 1,
          starts_at: inHours(1),
        });
        await save(id, 1, { title: "Big sale", slug: "sale" });

        const second = await schedule(id, {
          revision: 2,
          starts_at: inHours(3),
        });

        expect(second.scheduled.id).not.toBe(first.scheduled.id);
        expect(await versions(id, "scheduled")).toMatchObject([
          { id: second.scheduled.id, title: "Big sale", revision: 2 },
        ]);
      });

      it("changes only the times without a revision", async () => {
        const { id } = await create({ title: "Sale", slug: "sale" });
        const ends_at = inHours(9);
        await schedule(id, { revision: 1, starts_at: inHours(1), ends_at });
        await save(id, 1, { title: "Half a sent", slug: "sale" });

        const starts_at = inHours(3);
        const entry = await schedule(id, { starts_at });

        expect(entry.scheduled).toMatchObject({
          starts_at,
          ends_at,
          revision: 1,
        });
        expect(await versions(id, "scheduled")).toMatchObject([
          { title: "Sale" },
        ]);

        // The end that it has would come before the new start.
        const late = await post(`/${id}/schedule`, { starts_at: inHours(10) });
        expect(late.data.errors).toMatchObject([
          { path: "ends_at", code: "ends_before_start" },
        ]);
        const open = await schedule(id, {
          starts_at: inHours(10),
          ends_at: null,
        });
        expect(open.scheduled.ends_at).toBeNull();
      });

      it("has nothing to change without a schedule", async () => {
        const { id } = await create({ title: "Sale", slug: "sale" });

        const { status } = await post(`/${id}/schedule`, {
          starts_at: inHours(1),
        });

        expect(status).toBe(404);
      });

      it("is checked as a publish is, with the times", async () => {
        await createLive("Old sale", "sale");
        const { id } = await create({
          slug: "sale",
          blocks: [{ type: "hero", fields: {} }],
        });

        const { status, data } = await post(`/${id}/schedule`, {
          revision: 1,
          starts_at: inHours(-1),
        });

        expect(status).toBe(400);
        expect(data.code).toBe("invalid_content");
        expect(data.errors).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              path: "starts_at",
              code: "not_in_future",
            }),
            expect.objectContaining({ path: "slug", code: "slug_in_use" }),
            expect.objectContaining({ path: "title", code: "required" }),
          ]),
        );
        expect(await versions(id, "scheduled")).toEqual([]);
      });

      it("refuses a stale revision and a body without a time", async () => {
        const { id } = await create({ title: "Sale", slug: "sale" });
        await save(id, 1, { title: "Big sale", slug: "sale" });

        const stale = await post(`/${id}/schedule`, {
          revision: 1,
          starts_at: inHours(1),
        });
        expect(stale.status).toBe(409);
        expect(stale.data).toMatchObject({
          code: "revision_conflict",
          message: expect.stringContaining("was not scheduled"),
        });
        for (const body of [
          { revision: 2 },
          { revision: 2, starts_at: "tomorrow" },
          { revision: 2, starts_at: null },
          { revision: 2, starts_at: inHours(1), day: "1 May" },
        ]) {
          expect((await post(`/${id}/schedule`, body)).status).toBe(400);
        }
        expect(await versions(id, "scheduled")).toEqual([]);
      });

      it("leaves one schedule when two are made at once", async () => {
        const { id } = await create({ title: "Sale", slug: "sale" });

        const answers = await Promise.all(
          [1, 2, 3, 4].map((hours) =>
            post(`/${id}/schedule`, { revision: 1, starts_at: inHours(hours) }),
          ),
        );

        expect(answers.map(({ status }) => status)).toEqual([
          200, 200, 200, 200,
        ]);
        expect(await versions(id, "scheduled")).toHaveLength(1);
      });

      it("keeps an image that is only in what is scheduled", async () => {
        const images = "/admin/content/images";
        const { id: imageId } = await getContainer()
          .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
          .createImage({
            id: "sfimage_towel",
            file_id: "file_towel",
            url: "https://files.example.com/towel.png",
            type: "image/png",
            name: "towel.png",
            size: 100,
            width: 4,
            height: 2,
            created_by: null,
          });
        const { id } = await create({
          title: "Sale",
          slug: "sale",
          fields: { seo_image: imageId },
        });
        await schedule(id, { revision: 1, starts_at: inHours(1) });
        await save(id, 1, { title: "Sale", slug: "sale" });
        const removeImage = async () =>
          await api
            .delete(`${images}/${imageId}`, anna)
            .catch(({ response }) => response);

        expect((await removeImage()).data.code).toBe("image_in_use");

        expect((await remove(`/${id}/schedule`)).status).toBe(200);
        expect((await removeImage()).status).toBe(200);
      });
    });

    describe("cancelling", () => {
      it("takes the schedule away and leaves the rest", async () => {
        const live = await createLive("Sale", "sale");
        const { scheduled } = await schedule(live.id, {
          revision: 1,
          starts_at: inHours(1),
        });

        const { status, data } = await remove(`/${live.id}/schedule`);

        expect(status).toBe(200);
        expect(data).toEqual({
          id: scheduled.id,
          object: "schedule",
          deleted: true,
          parent: live,
        });
        expect(await read(live.id)).toEqual(live);
        expect((await remove(`/${live.id}/schedule`)).status).toBe(404);
      });

      it("is not done by taking the page offline, but by deleting it", async () => {
        const { id } = await createLive("Sale", "sale");
        const { scheduled } = await schedule(id, {
          revision: 1,
          starts_at: inHours(1),
        });

        const offline = await change(`/${id}/unpublish`, {});

        expect(offline).toMatchObject({ status: "draft", scheduled });
        expect((await remove(`/${id}`)).status).toBe(200);
        expect(await versions(id)).toEqual([]);
      });
    });

    describe("publishing by hand", () => {
      it("takes the schedule away", async () => {
        const { id } = await create({ title: "Sale", slug: "sale" });
        await schedule(id, { revision: 1, starts_at: inHours(1) });

        const entry = await publish(id);

        expect(entry).toMatchObject({ status: "published", scheduled: null });
        expect(await read(id)).toEqual(entry);
        expect(await versions(id)).toMatchObject([
          { status: "draft" },
          { status: "published", number: 1, starts_at: null },
        ]);
      });

      it("puts the schedule back when a later step fails", async () => {
        const { id } = await create({ title: "Sale", slug: "sale" });
        await schedule(id, {
          revision: 1,
          starts_at: inHours(1),
          ends_at: inHours(2),
          day: "2027-05-01",
        });
        const before = await versions(id, "scheduled");
        const entry = await read(id);

        await expect(
          failingPublishWorkflow(getContainer()).run({
            input: { id, revision: 1, user_id: null },
          }),
        ).rejects.toMatchObject({ message: "A later step" });

        expect(await read(id)).toEqual(entry);
        expect(await versions(id, "scheduled")).toEqual(
          before.map((row) => ({ ...row, updated_at: expect.any(Date) })),
        );
      });

      it("leaves a schedule that was made before the undo", async () => {
        const { id } = await create({ title: "Sale", slug: "sale" });
        await schedule(id, { revision: 1, starts_at: inHours(1) });
        let later: Row = {};
        meanwhile = async () => {
          later = await schedule(id, { revision: 1, starts_at: inHours(5) });
        };

        await expect(
          failingPublishWorkflow(getContainer()).run({
            input: { id, revision: 1, user_id: null },
          }),
        ).rejects.toMatchObject({ message: "A later step" });

        expect((await read(id)).scheduled).toEqual(later.scheduled);
      });
    });

    describe("undoing", () => {
      it("puts back what was scheduled before", async () => {
        const { id } = await create({ title: "Sale", slug: "sale" });
        const fail = (starts_at: string) =>
          failingScheduleWorkflow(getContainer()).run({
            input: { id, revision: 1, starts_at },
          });

        await expect(fail(inHours(5))).rejects.toMatchObject({
          message: "A later step",
        });
        expect((await read(id)).scheduled).toBeNull();

        const { scheduled } = await schedule(id, {
          revision: 1,
          starts_at: inHours(1),
        });
        await expect(fail(inHours(5))).rejects.toMatchObject({
          message: "A later step",
        });
        expect((await read(id)).scheduled).toEqual(scheduled);

        await expect(
          failingCancelWorkflow(getContainer()).run({ input: { id } }),
        ).rejects.toMatchObject({ message: "A later step" });
        expect((await read(id)).scheduled).toEqual(scheduled);
      });

      it("does not bring back a schedule from before a publish", async () => {
        const { id } = await create({ title: "Sale", slug: "sale" });
        await schedule(id, { revision: 1, starts_at: inHours(1) });
        meanwhile = async () => await publish(id, 1);

        await expect(
          failingCancelWorkflow(getContainer()).run({ input: { id } }),
        ).rejects.toMatchObject({ message: "A later step" });

        expect(await read(id)).toMatchObject({
          status: "published",
          scheduled: null,
        });
      });

      it("leaves what was changed since", async () => {
        const { id } = await create({ title: "Sale", slug: "sale" });
        let later: Row = {};
        meanwhile = async () => {
          later = await schedule(id, { starts_at: inHours(7) });
        };

        await expect(
          failingScheduleWorkflow(getContainer()).run({
            input: { id, revision: 1, starts_at: inHours(5) },
          }),
        ).rejects.toMatchObject({ message: "A later step" });

        expect((await read(id)).scheduled).toEqual(later.scheduled);
      });
    });
  },
});
