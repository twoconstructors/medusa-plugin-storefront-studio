import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  type StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { createUserAccountWorkflow } from "@medusajs/medusa/core-flows"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "medusa-plugin-storefront-studio/modules/storefront-studio"
import {
  EntryEvents,
  storefrontStudioPublishEntryWorkflow,
  storefrontStudioUnpublishEntryWorkflow,
} from "medusa-plugin-storefront-studio/workflows"
import { NO_IDS, rowsOf } from "../rows"

jest.setTimeout(120 * 1000)

const URL = "/admin/content/entries"

const TABLES = [
  "storefront_studio_entry",
  "storefront_studio_entry_channel",
  "storefront_studio_entry_locale",
  "storefront_studio_entry_version",
  "storefront_studio_hero",
  "storefront_studio_page",
  "storefront_studio_rich_text",
]

/** What happens between a change and the later step that fails. */
let meanwhile: () => Promise<unknown> = async () => undefined

const failStep = createStep(
  "test-fail-publish",
  async (): Promise<StepResponse<null>> => {
    await meanwhile()
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "A later step")
  }
)

const failingPublishWorkflow = createWorkflow(
  "failing-publish",
  function (input: { id: string; revision: number; user_id: string | null }) {
    const published = storefrontStudioPublishEntryWorkflow.runAsStep({ input })
    failStep()
    return new WorkflowResponse(published)
  }
)

const failingUnpublishWorkflow = createWorkflow(
  "failing-unpublish",
  function (input: { id: string }) {
    const unpublished = storefrontStudioUnpublishEntryWorkflow.runAsStep({
      input,
    })
    failStep()
    return new WorkflowResponse(unpublished)
  }
)

const validated: unknown[] = []
storefrontStudioPublishEntryWorkflow.hooks.validate(async (input) => {
  validated.push(input)
  if (input.content.title === "Forbidden") {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Not this title.")
  }
})

medusaIntegrationTestRunner({
  testSuite: ({ api, dbConnection, getContainer }) => {
    type Config = { headers: Record<string, string> }
    type Row = Record<string, any>
    let anna: Config
    let ben: Config
    let events: { name: string; data: unknown }[]

    const service = () =>
      getContainer().resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)

    const signIn = async (first_name: string) => {
      const email = `${first_name.toLowerCase()}@example.com`
      const password = "supersecret"
      const { authIdentity } = await getContainer()
        .resolve(Modules.AUTH)
        .register("emailpass", { body: { email, password } })
      await createUserAccountWorkflow(getContainer()).run({
        input: {
          authIdentityId: authIdentity!.id,
          userData: { email, first_name },
        },
      })
      const { data } = await api.post("/auth/user/emailpass", {
        email,
        password,
      })
      return { headers: { authorization: `Bearer ${data.token}` } }
    }

    /** The answer to a request, also when it is an error. */
    const get = async (path: string, config: object = anna) =>
      await api.get(`${URL}${path}`, config).catch(({ response }) => response)
    const post = async (path: string, body: object, config: object = anna) =>
      await api
        .post(`${URL}${path}`, body, config)
        .catch(({ response }) => response)
    const remove = async (path: string, config: object = anna) =>
      await api
        .delete(`${URL}${path}`, config)
        .catch(({ response }) => response)

    const create = async (body: object = {}) => {
      const { status, data } = await post("", { type: "page", ...body })
      expect(status).toBe(200)
      return data.entry
    }
    const publish = async (id: string, revision = 1) => {
      const { status, data } = await post(`/${id}/publish`, { revision })
      expect({ status, errors: data.errors }).toEqual({ status: 200 })
      return data.entry
    }
    /** A page that is live. */
    const createLive = async (title: string, slug: string, body = {}) =>
      await publish((await create({ title, slug, ...body })).id)

    const hero = (heading: string, id?: string) => ({
      ...(id && { id }),
      type: "hero",
      fields: { heading },
    })
    const richText = (text: string) => ({
      type: "rich_text",
      fields: {
        content: JSON.stringify({
          type: "doc",
          content: [{ type: "paragraph", content: [{ type: "text", text }] }],
        }),
      },
    })

    const rows = async (table: string, entryId?: string): Promise<Row[]> => {
      const { rows } = await dbConnection.raw(
        `select * from ?? ${entryId ? "where entry_id = ?" : ""} order by id`,
        entryId ? [table, entryId] : [table]
      )
      return rows
    }
    /** Every row of the plugin's tables, without when it was last written. */
    const everything = async () =>
      Object.fromEntries(
        await Promise.all(
          TABLES.map(async (table) => [
            table,
            (await rows(table)).map(({ updated_at: _updated, ...row }) => row),
          ])
        )
      )

    const until = async (isDone: () => boolean | Promise<boolean>) => {
      for (let tries = 0; tries < 100 && !(await isDone()); tries++) {
        await new Promise((resolve) => setTimeout(resolve, 50))
      }
    }

    /** The plugin's events up to that of a page published now, without it. */
    const eventsSoFar = async () => {
      const { id } = await createLive("Marker", "marker")
      const isMarker = ({ data }: { data: unknown }) =>
        (data as { id: string }).id === id
      await until(() => events.some(isMarker))
      return events.filter((event) => !isMarker(event))
    }

    /**
     * Holds the locks on these pages' addresses, starts the requests one by one,
     * each when those before it wait for a lock, and then lets them go. So all
     * have started before any can write, and the first in line goes first.
     */
    const atOnce = async <T>(slugs: string[], requests: (() => Promise<T>)[]) => {
      const holder = await dbConnection.transaction()
      for (const slug of slugs) {
        await holder.raw(
          "select pg_advisory_xact_lock(hashtextextended(?, 0))",
          [`storefront_studio_slug:page:${slug}`]
        )
      }
      const started: Promise<T>[] = []
      let waiting = 0
      for (const request of requests) {
        started.push(request())
        await until(async () => {
          const { rows } = await dbConnection.raw(
            `select count(*)::int as count from pg_stat_activity
             where datname = current_database() and wait_event_type = 'Lock'`
          )
          waiting = rows[0].count
          return waiting === started.length
        })
      }
      await holder.commit()
      const answers = await Promise.all(started)
      expect(waiting).toBe(requests.length)
      return answers
    }

    const record = async ({ name, data }: { name: string; data: unknown }) => {
      events.push({ name, data })
    }

    beforeEach(async () => {
      anna = await signIn("Anna")
      ben = await signIn("Ben")
      events = []
      validated.length = 0
      meanwhile = async () => undefined
      for (const name of Object.values(EntryEvents)) {
        getContainer()
          .resolve(Modules.EVENT_BUS)
          .subscribe(name, record, { subscriberId: `test-${name}` })
      }
    })

    afterEach(() => {
      for (const name of Object.values(EntryEvents)) {
        getContainer()
          .resolve(Modules.EVENT_BUS)
          .unsubscribe(name, record, { subscriberId: `test-${name}` })
      }
    })

    it("answers 401 without an admin login", async () => {
      const { id } = await createLive("About", "about")
      const before = await everything()

      for (const answer of [
        await post(`/${id}/publish`, { revision: 1 }, {}),
        await post(`/${id}/unpublish`, {}, {}),
        await get(`/${id}/versions`, {}),
        await get(`/${id}/versions/1`, {}),
        await post(`/${id}/versions/1/restore`, { revision: 1 }, {}),
        await remove(`/${id}`, {}),
      ]) {
        expect(answer.status).toBe(401)
      }
      expect(await everything()).toEqual(before)
    })

    it("answers 404 for an unknown entry", async () => {
      // PostgreSQL cannot take the second one.
      for (const id of ["nope", "%00"]) {
        for (const { status } of [
          await post(`/${id}/publish`, { revision: 1 }),
          await post(`/${id}/unpublish`, {}),
          await get(`/${id}/versions`),
          await get(`/${id}/versions/1`),
          await post(`/${id}/versions/1/restore`, { revision: 1 }),
          await remove(`/${id}`),
        ]) {
          expect(status).toBe(404)
        }
      }
    })

    describe("publishing", () => {
      it("makes the draft live and adds it to the history", async () => {
        const created = await create({
          title: "About us",
          slug: "about",
          fields: { seo_title: "About", hide_from_search: true },
          blocks: [hero("First"), richText("Second"), hero("Third")],
        })
        const [first, second, third] = created.draft.blocks

        const { status, data } = await post(
          `/${created.id}/publish`,
          { revision: 1 },
          ben
        )

        expect(status).toBe(200)
        expect(data).toEqual({
          entry: {
            ...created,
            status: "published",
            published_at: expect.stringMatching(/^\d{4}-.*Z$/),
            live: { title: "About us", slug: "about" },
          },
        })
        expect((await get(`/${created.id}`)).data).toEqual(data)

        const publishedAt = new Date(data.entry.published_at)
        expect(await rows("storefront_studio_entry")).toMatchObject([
          { title: "About us", slug: "about", published_at: publishedAt },
        ])
        expect(await rows("storefront_studio_page")).toMatchObject([
          {
            id: expect.stringMatching(/^sfpage_/),
            entry_id: created.id,
            seo_title: "About",
            seo_description: "",
            hide_from_search: true,
          },
        ])
        const heroes = await rows("storefront_studio_hero", created.id)
        expect(heroes.sort((a, b) => a.rank - b.rank)).toMatchObject([
          { id: first.id, rank: 0, locales: null, heading: "First" },
          { id: third.id, rank: 2, locales: null, heading: "Third" },
        ])
        expect(
          await rows("storefront_studio_rich_text", created.id)
        ).toMatchObject([
          { id: second.id, rank: 1, content: second.fields.content },
        ])
        const { title, slug, sales_channel_ids, fields, blocks } = created.draft
        expect((await get(`/${created.id}/versions/1`)).data).toEqual({
          version: {
            number: 1,
            revision: 1,
            title,
            slug,
            published_at: data.entry.published_at,
            published_by: { id: expect.any(String), name: "Ben" },
            starts_at: null,
            sales_channel_ids,
            fields,
            translations: {},
            blocks,
          },
        })
        expect(await eventsSoFar()).toEqual([
          {
            name: "storefront_studio.entry.published",
            data: { id: created.id, type: "page", product_id: null, collection_id: null, category_id: null, slug: "about", locales: [] },
          },
        ])
      })

      it("keeps the ids of blocks and replaces the rest", async () => {
        const { id, draft } = await createLive("Old", "old", {
          fields: { seo_title: "Old" },
          blocks: [hero("A"), hero("B"), richText("C")],
        })
        const [a, b] = draft.blocks
        const before = await everything()
        const saved = await post(`/${id}`, {
          revision: 1,
          title: "New",
          slug: "new",
          blocks: [
            hero("D"),
            { ...b, locales: ["de-DE"], fields: { heading: "B2" } },
          ],
        })
        const [d] = saved.data.entry.draft.blocks

        // Nothing changes for visitors until the publish.
        expect(await rows("storefront_studio_hero")).toMatchObject(
          before.storefront_studio_hero
        )
        const entry = await publish(id, 2)

        expect(entry.status).toBe("published")
        expect(await rows("storefront_studio_entry")).toMatchObject([
          { id, title: "New", slug: "new" },
        ])
        const [page] = before.storefront_studio_page
        expect(await rows("storefront_studio_page")).toMatchObject([
          { id: page.id, created_at: page.created_at, seo_title: "" },
        ])
        const old = before.storefront_studio_hero.find(
          (row: Row) => row.id === b.id
        )
        const heroes = await rows("storefront_studio_hero")
        expect(heroes.sort((x, y) => x.rank - y.rank)).toMatchObject([
          { id: d.id, rank: 0, heading: "D" },
          {
            id: b.id,
            rank: 1,
            heading: "B2",
            locales: ["de-DE"],
            created_at: old.created_at,
          },
        ])
        expect(heroes.map((row) => row.id)).not.toContain(a.id)
        expect(await rows("storefront_studio_rich_text")).toEqual([])
        expect((await eventsSoFar())[1]).toEqual({
          name: "storefront_studio.entry.published",
          data: {
            id,
            type: "page",
            product_id: null,
            collection_id: null,
            category_id: null,
            slug: "new",
            previous_slug: "old",
            locales: [],
          },
        })
      })

      it("publishes a revision again that is already live", async () => {
        const first = await createLive("About", "about", {
          blocks: [hero("A")],
        })

        const again = await publish(first.id)

        expect(again).toEqual({
          ...first,
          published_at: expect.any(String),
        })
        expect(Date.parse(again.published_at)).toBeGreaterThan(
          Date.parse(first.published_at)
        )
        expect(
          (await get(`/${first.id}/versions`)).data.versions
        ).toMatchObject([
          { number: 2, revision: 1, published_at: again.published_at },
          { number: 1, revision: 1, published_at: first.published_at },
        ])
        const event = {
          name: "storefront_studio.entry.published",
          data: { id: first.id, type: "page", product_id: null, collection_id: null, category_id: null, slug: "about", locales: [] },
        }
        expect(await eventsSoFar()).toEqual([event, event])
      })

      it("reports every problem at once and writes nothing", async () => {
        await createLive("About", "about")
        const { id, draft } = await create({
          slug: "about",
          blocks: [
            { type: "hero", fields: { button_label: "Read more" } },
            { type: "rich_text" },
          ],
        })
        const [first, second] = draft.blocks
        const before = await everything()

        const { status, data } = await post(`/${id}/publish`, { revision: 1 })

        expect(status).toBe(400)
        expect(data).toMatchObject({
          type: "invalid_data",
          code: "invalid_content",
          message: expect.any(String),
        })
        expect(data.errors.map(({ path, code }) => [path, code])).toEqual([
          ["slug", "slug_in_use"],
          ["title", "required"],
          [`blocks.${first.id}.fields.heading`, "required"],
          [`blocks.${first.id}.fields.button_link`, "incomplete_group"],
          [`blocks.${second.id}.fields.content`, "required"],
        ])
        expect(await everything()).toEqual(before)
        expect(await eventsSoFar()).toHaveLength(1)
      })

      it("refuses an old revision and says who saved", async () => {
        const { id } = await createLive("About", "about")
        const saved = await post(`/${id}`, { revision: 1, title: "" }, ben)
        const before = await everything()

        const { status, data } = await post(`/${id}/publish`, { revision: 1 })

        const { saved_at, saved_by } = saved.data.entry.draft
        expect(status).toBe(409)
        expect(data).toEqual({
          type: "conflict",
          code: "revision_conflict",
          message: expect.stringContaining("not published"),
          revision: 2,
          saved_at,
          saved_by,
        })
        expect(saved_by.name).toBe("Ben")
        expect(await everything()).toEqual(before)
        expect((await post(`/${id}/publish`, {})).status).toBe(400)
      })

      it("checks the revision again when it has the locks", async () => {
        const { id } = await create({ title: "About", slug: "about" })
        const before = await everything()

        await expect(
          service().publishEntry({
            id,
            revision: 2,
            content: {
              title: "Mine",
              slug: "mine",
              sales_channel_ids: null,
              fields: {},
              translations: {},
              blocks: [],
            },
            user_id: null,
          })
        ).rejects.toMatchObject({ code: "revision_conflict", revision: 1 })

        expect(await everything()).toEqual(before)
      })

      it("gives a slug that two pages publish at once to one of them", async () => {
        const first = await create({
          title: "First",
          slug: "about",
          blocks: [hero("First")],
        })
        const second = await create({
          title: "Second",
          slug: "about",
          blocks: [hero("Second")],
        })

        const answers = await atOnce(
          ["about"],
          [
            () => post(`/${first.id}/publish`, { revision: 1 }),
            () => post(`/${second.id}/publish`, { revision: 1 }),
          ]
        )

        expect(answers.map(({ status }) => status).sort()).toEqual([200, 400])
        const refused = answers.find(({ status }) => status === 400)!
        expect(refused.data).toMatchObject({
          code: "invalid_content",
          errors: [{ path: "slug", code: "slug_in_use" }],
        })
        const winner = answers.find(({ status }) => status === 200)!.data.entry
        const live = await rows("storefront_studio_entry")
        expect(live.filter(({ slug }) => slug === "about")).toMatchObject([
          { id: winner.id },
        ])
        for (const table of ["hero", "page"]) {
          expect(await rows(`storefront_studio_${table}`)).toMatchObject([
            { entry_id: winner.id },
          ])
        }
        const loser = winner.id === first.id ? second.id : first.id
        expect((await get(`/${loser}`)).data.entry.status).toBe("draft")
        expect((await get(`/${loser}/versions`)).data.count).toBe(0)
      })

      it("can be stopped by the validate hook", async () => {
        const { id } = await create({ title: "Forbidden", slug: "no" })
        const before = await everything()

        const { status, data } = await post(`/${id}/publish`, { revision: 1 })

        expect(status).toBe(400)
        expect(data.message).toBe("Not this title.")
        expect(validated).toMatchObject([
          { id, type: "page", content: { title: "Forbidden", slug: "no" } },
        ])
        expect(await everything()).toEqual(before)
      })
    })

    describe("a later step that fails", () => {
      const failToPublish = async (id: string, revision: number) => {
        await expect(
          failingPublishWorkflow(getContainer()).run({
            input: { id, revision, user_id: null },
          })
        ).rejects.toMatchObject({ message: "A later step" })
      }
      /** A live page whose draft changes everything about it. */
      const createChanged = async () => {
        const { id, draft } = await createLive("Old", "old", {
          fields: { seo_title: "Old" },
          blocks: [hero("A"), hero("B"), richText("C")],
        })
        const { status } = await post(`/${id}`, {
          revision: 1,
          title: "New",
          slug: "new",
          blocks: [hero("D"), { ...draft.blocks[1], fields: { heading: "B2" } }],
        })
        expect(status).toBe(200)
        return id
      }

      it("leaves what was live and the history as they were", async () => {
        const id = await createChanged()
        const before = await everything()
        let between: Row = {}
        meanwhile = async () => {
          between = await everything()
        }

        await failToPublish(id, 2)

        // The publish had been committed.
        expect(between.storefront_studio_entry).toMatchObject([{ slug: "new" }])
        expect(between.storefront_studio_entry_version).toHaveLength(3)
        expect(await everything()).toEqual(before)
        expect((await get(`/${id}`)).data.entry.status).toBe("changed")
        expect(await eventsSoFar()).toHaveLength(1)
      })

      it("leaves a page that was never live offline", async () => {
        const { id } = await create({
          title: "New",
          slug: "new",
          blocks: [hero("A")],
        })
        const before = await everything()

        await failToPublish(id, 1)

        expect(await everything()).toEqual(before)
        expect(await eventsSoFar()).toEqual([])
      })

      it("puts an unpublished page back", async () => {
        const id = await createChanged()
        const before = await everything()

        await expect(
          failingUnpublishWorkflow(getContainer()).run({ input: { id } })
        ).rejects.toMatchObject({ message: "A later step" })

        expect(await everything()).toEqual(before)
        expect(await eventsSoFar()).toHaveLength(1)
      })

      it("does not undo what someone else published since", async () => {
        const id = await createChanged()
        meanwhile = async () => {
          await post(`/${id}`, { revision: 2, title: "Newer", slug: "newer" })
          await publish(id, 3)
        }

        await failToPublish(id, 2)

        expect((await get(`/${id}`)).data.entry.status).toBe("published")
        expect(await rows("storefront_studio_entry")).toMatchObject([
          { title: "Newer", slug: "newer" },
        ])
        expect(await rows("storefront_studio_hero")).toEqual([])
      })

      it("leaves a page offline that someone else unpublished too", async () => {
        const id = await createChanged()
        meanwhile = async () => {
          expect((await post(`/${id}/unpublish`, {})).status).toBe(200)
        }

        await expect(
          failingUnpublishWorkflow(getContainer()).run({ input: { id } })
        ).rejects.toMatchObject({ message: "A later step" })

        expect((await get(`/${id}`)).data.entry.status).toBe("draft")
        expect(await rows("storefront_studio_hero")).toEqual([])
      })

      it("never gives two pages one address", async () => {
        const id = await createChanged()
        const other = await create({ title: "Other", slug: "old" })
        meanwhile = async () => await publish(other.id)

        await failToPublish(id, 2)

        const live = await rows("storefront_studio_entry")
        expect(live.filter(({ slug }) => slug !== null)).toMatchObject([
          { id: other.id, slug: "old" },
        ])
        // Offline, but whole: the draft and the history are there.
        expect((await get(`/${id}`)).data.entry).toMatchObject({
          status: "draft",
          published_at: null,
          draft: { title: "New", slug: "new" },
        })
        expect((await get(`/${id}/versions`)).data.count).toBe(1)
        expect(await rows("storefront_studio_hero", id)).toEqual([])
        expect(await rows("storefront_studio_page", id)).toEqual([])
      })
    })

    describe("unpublishing", () => {
      it("removes the live rows and keeps the draft and the history", async () => {
        const live = await createLive("About", "about", {
          fields: { seo_title: "About" },
          blocks: [hero("A"), richText("B")],
        })
        const versions = await rows("storefront_studio_entry_version")

        const { status, data } = await post(`/${live.id}/unpublish`, {})

        expect(status).toBe(200)
        expect(data).toEqual({
          entry: {
            ...live,
            status: "draft",
            published_at: null,
            live: null,
            old_addresses: [
              { locale: null, slug: "about", stopped_at: expect.any(String) },
            ],
          },
        })
        expect(await rows("storefront_studio_entry")).toMatchObject([
          { id: live.id, title: "", slug: null, published_at: null },
        ])
        for (const table of ["page", "hero", "rich_text"]) {
          expect(await rows(`storefront_studio_${table}`)).toEqual([])
        }
        expect(await rows("storefront_studio_entry_version")).toEqual(versions)

        // A second time does nothing.
        const again = await post(`/${live.id}/unpublish`, {})
        expect(again.status).toBe(200)
        expect(again.data).toEqual(data)
        expect((await eventsSoFar()).slice(1)).toEqual([
          {
            name: "storefront_studio.entry.unpublished",
            data: { id: live.id, type: "page", product_id: null, collection_id: null, category_id: null, slug: "about", locales: [] },
          },
        ])
      })

      it("answers and sends its event also when a delete follows at once", async () => {
        const live = await createLive("About", "about", {
          blocks: [hero("A")],
        })
        // Waits for the whole table, so nothing gets to read it between the
        // unpublish's commit and this delete.
        const deleteNext = async () =>
          await dbConnection.transaction(async (transaction) => {
            await transaction.raw(
              "lock table storefront_studio_entry in access exclusive mode"
            )
            await transaction.raw(
              "delete from storefront_studio_entry where id = ?",
              [live.id]
            )
          })

        const [answer] = await atOnce<any>(
          ["about"],
          [() => post(`/${live.id}/unpublish`, {}), deleteNext]
        )

        expect((await get(`/${live.id}`)).status).toBe(404)
        expect(answer.status).toBe(200)
        expect(answer.data).toEqual({
          entry: {
            ...live,
            status: "draft",
            published_at: null,
            live: null,
            old_addresses: [
              { locale: null, slug: "about", stopped_at: expect.any(String) },
            ],
          },
        })
        expect((await eventsSoFar())[1]).toEqual({
          name: "storefront_studio.entry.unpublished",
          data: { id: live.id, type: "page", product_id: null, collection_id: null, category_id: null, slug: "about", locales: [] },
        })
      })

      it("frees the slug for another page", async () => {
        const { id } = await createLive("First", "about", {
          blocks: [hero("A")],
        })
        await post(`/${id}/unpublish`, {})

        await createLive("Second", "about")

        const refused = await post(`/${id}/publish`, { revision: 1 })
        expect(refused.status).toBe(400)
        expect(refused.data.errors).toMatchObject([{ code: "slug_in_use" }])

        await post(`/${id}`, {
          revision: 1,
          title: "First",
          slug: "about-us",
        })
        await publish(id, 2)
        expect((await get(`/${id}/versions`)).data.versions).toMatchObject([
          { number: 2, slug: "about-us" },
          { number: 1, slug: "about" },
        ])
        // It was not live, so there is no address that stopped working.
        expect((await eventsSoFar()).at(-1)!.data).toEqual({
          id,
          type: "page",
          product_id: null,
          collection_id: null,
          category_id: null,
          slug: "about-us",
          locales: [],
        })
      })
    })

    it("frees a slug only under its lock", async () => {
      const first = await createLive("First", "first")
      const second = await createLive("Second", "second")

      const answers = await atOnce(
        ["first", "second"],
        [
          () => post(`/${first.id}/unpublish`, {}),
          () => remove(`/${second.id}`),
        ]
      )

      expect(answers.map(({ status }) => status)).toEqual([200, 200])
    })

    describe("the history", () => {
      it("has the last published first, without the content", async () => {
        const { id } = await createLive("One", "one", { blocks: [hero("A")] })
        await post(`/${id}`, { revision: 1, title: "Two", slug: "two" })
        await post(`/${id}`, { revision: 2, title: "Three", slug: "three" })
        await post(`/${id}/publish`, { revision: 3 }, ben)

        const { status, data } = await get(`/${id}/versions`)

        expect(status).toBe(200)
        expect(data).toEqual({
          versions: [
            {
              number: 2,
              revision: 3,
              title: "Three",
              slug: "three",
              published_at: (await get(`/${id}`)).data.entry.published_at,
              published_by: { id: expect.any(String), name: "Ben" },
              starts_at: null,
            },
            {
              number: 1,
              revision: 1,
              title: "One",
              slug: "one",
              published_at: expect.any(String),
              published_by: { id: expect.any(String), name: "Anna" },
              starts_at: null,
            },
          ],
          count: 2,
          offset: 0,
          limit: 20,
        })
        const page = await get(`/${id}/versions?limit=1&offset=1`)
        expect(page.data).toMatchObject({
          versions: [{ number: 1 }],
          count: 2,
          offset: 1,
          limit: 1,
        })
      })

      it("answers 404 for an unknown version", async () => {
        const { id } = await createLive("One", "one")

        for (const number of ["0", "2", "1.5", "x", "99999999999", "%00"]) {
          const path = `/${id}/versions/${number}`
          expect((await get(path)).status).toBe(404)
          expect((await post(`${path}/restore`, { revision: 1 })).status).toBe(
            404
          )
        }
      })
    })

    describe("restoring a version", () => {
      it("saves it as the draft and leaves the live page alone", async () => {
        const first = await createLive("One", "one", {
          fields: { seo_title: "One" },
          blocks: [hero("A"), richText("B")],
        })
        const { id } = first
        await post(`/${id}`, { revision: 1, title: "Two", slug: "two" })
        await publish(id, 2)
        await createLive("Other", "one")
        const before = await everything()

        const { status, data } = await post(
          `/${id}/versions/1/restore`,
          { revision: 2 },
          ben
        )

        expect(status).toBe(200)
        expect(data).toMatchObject({
          entry: {
            id,
            status: "changed",
            draft: {
              revision: 3,
              title: "One",
              slug: "one",
              saved_by: { name: "Ben" },
            },
          },
          warnings: [{ path: "slug", code: "slug_in_use" }],
        })
        expect(data.entry.draft.fields).toEqual(first.draft.fields)
        // The ids too, so that a publish brings the same blocks back.
        expect(data.entry.draft.blocks).toEqual(first.draft.blocks)

        const isPublished = ({ status }: Row) => status === "published"
        const { storefront_studio_entry_version: after, ...live } =
          await everything()
        const { storefront_studio_entry_version: versions, ...liveBefore } =
          before
        expect(live).toEqual(liveBefore)
        expect(after.filter(isPublished)).toEqual(versions.filter(isPublished))
      })

      it("refuses an old revision", async () => {
        const { id } = await createLive("One", "one")
        await post(`/${id}`, { revision: 1, title: "Two" })
        const before = await everything()

        const { status, data } = await post(`/${id}/versions/1/restore`, {
          revision: 1,
        })

        expect(status).toBe(409)
        expect(data).toMatchObject({ code: "revision_conflict", revision: 2 })
        expect((await post(`/${id}/versions/1/restore`, {})).status).toBe(400)
        expect(await everything()).toEqual(before)
      })

      it("keeps a block that no longer exists, and warns", async () => {
        const { id } = await createLive("One", "one")
        await rowsOf(service(), "EntryVersion").create({
          ...NO_IDS,
          entry_id: id,
          status: "published",
          number: 2,
          revision: 1,
          title: "Two",
          slug: "two",
          content: {
            title: "Two",
            slug: "two",
            fields: {},
            blocks: [
              { id: "sfold_1", type: "carousel", locales: null, fields: {} },
            ],
          },
        })

        const { status, data } = await post(`/${id}/versions/2/restore`, {
          revision: 1,
        })

        expect(status).toBe(200)
        const problem = { path: "blocks.sfold_1.type", code: "unknown_block" }
        expect(data).toMatchObject({
          entry: {
            draft: {
              revision: 2,
              title: "Two",
              blocks: [{ id: "sfold_1", type: "carousel" }],
            },
          },
          warnings: [problem],
        })
        const refused = await post(`/${id}/publish`, { revision: 2 })
        expect(refused.status).toBe(400)
        expect(refused.data).toMatchObject({
          code: "invalid_content",
          errors: [problem],
        })
      })
    })

    describe("deleting", () => {
      it("leaves no row with the entry's id", async () => {
        const body = {
          fields: { seo_title: "SEO" },
          blocks: [hero("A"), richText("B")],
        }
        const { id } = await createLive("About", "about", body)
        const other = await createLive("Other", "other", body)
        for (const entry_id of [id, other.id]) {
          await rowsOf(service(), "EntryLocale").create({
            entry_id,
            locale: "lv-LV",
          })
          await rowsOf(service(), "EntryChannel").create({
            entry_id,
            sales_channel_id: "sc_1",
          })
        }

        const { status, data } = await remove(`/${id}`)

        expect(status).toBe(200)
        expect(data).toEqual({ id, object: "entry", deleted: true })
        const { storefront_studio_entry: entries, ...owned } =
          await everything()
        expect(entries.map((row: Row) => row.id)).toEqual([other.id])
        for (const [table, left] of Object.entries(owned)) {
          const ids = new Set((left as Row[]).map(({ entry_id }) => entry_id))
          expect({ table, ids: [...ids] }).toEqual({ table, ids: [other.id] })
        }
        expect((await get(`/${id}`)).status).toBe(404)
        expect((await remove(`/${id}`)).status).toBe(404)

        // Its address is free.
        await createLive("New", "about")
        expect((await eventsSoFar())[2]).toEqual({
          name: "storefront_studio.entry.deleted",
          // In Latvian it had no address of its own.
          data: { id, type: "page", product_id: null, collection_id: null, category_id: null, slug: "about", locales: [] },
        })
      })

      it("sends no slug for an entry that is not live", async () => {
        const { id } = await create({ title: "Draft", slug: "draft" })

        expect((await remove(`/${id}`)).status).toBe(200)

        expect(await eventsSoFar()).toEqual([
          {
            name: "storefront_studio.entry.deleted",
            data: { id, type: "page", product_id: null, collection_id: null, category_id: null, slug: null, locales: [] },
          },
        ])
      })
    })
  },
})
