/** The posts of the blog and their categories, in the admin API and the Store API. */
import { dirname, join } from "path"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  type StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import {
  createApiKeysWorkflow,
  createSalesChannelsWorkflow,
  createUserAccountWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
} from "@medusajs/medusa/core-flows"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "medusa-plugin-storefront-studio/modules/storefront-studio"
import { storefrontStudioPublishEntryWorkflow } from "medusa-plugin-storefront-studio/workflows"

jest.setTimeout(120 * 1000)

const ENTRIES = "/admin/content/entries"
const DE = "de-DE"
const DAY = "2026-12-12"

type Updates = Record<"up" | "down", () => Promise<void>>

/** An update of the tables. No entry point has them. */
const migration = (name: string): new () => Updates =>
  require(
    join(
      dirname(require.resolve("medusa-plugin-storefront-studio/package.json")),
      ".medusa/server/src/modules/storefront-studio/migrations",
      name
    )
  )[name]

/** The update that moved the categories of a post out of its row. */
const toJoinTable = migration("Migration20270101084656")

/** The one that gave a version columns for parts of its content. */
const toColumns = migration("Migration20270102162006")

/** What happens between a publish and the later step that fails. */
let meanwhile: () => Promise<unknown> = async () => undefined

const failStep = createStep(
  "test-fail-blog",
  async (): Promise<StepResponse<null>> => {
    await meanwhile()
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "A later step")
  }
)
const failingPublishWorkflow = createWorkflow(
  "failing-publish-blog",
  function (input: { id: string; revision: number; user_id: string | null }) {
    const published = storefrontStudioPublishEntryWorkflow.runAsStep({ input })
    failStep()
    return new WorkflowResponse(published)
  }
)

medusaIntegrationTestRunner({
  testSuite: ({ api, dbConnection, getContainer }) => {
    type Row = Record<string, any>
    type Config = { headers: Record<string, string> }
    let admin: Config
    let webshopKey: string
    let bothKey: string
    let webshop: string
    let outlet: string

    /** An error of axios cannot be sent from a worker, and would hide the test. */
    const answer = async (request: Promise<Row>): Promise<Row> =>
      await request.catch(({ response }) => response)
    const post = async (path: string, body: object = {}): Promise<Row> =>
      await answer(api.post(`${ENTRIES}${path}`, body, admin))
    /** A change that has to succeed. Gives back the entry. */
    const change = async (path: string, body: object = {}): Promise<Row> => {
      const { status, data } = await post(path, body)
      expect({ path, status, errors: data.errors ?? data.message }).toEqual({
        path,
        status: 200,
        errors: undefined,
      })
      return data.entry
    }
    const publish = async ({ id, draft }: Row, more: object = {}) =>
      await change(`/${id}/publish`, { revision: draft.revision, ...more })
    const save = async ({ id, draft }: Row, changes: Row) => {
      const { title, slug, sales_channel_ids, fields, translations, blocks } =
        draft
      return await change(`/${id}`, {
        revision: draft.revision,
        title,
        slug,
        sales_channel_ids,
        translations,
        blocks,
        ...changes,
        fields: { ...fields, ...changes.fields },
      })
    }
    const remove = async ({ id }: Row) =>
      expect(
        (await answer(api.delete(`${ENTRIES}/${id}`, admin))).status
      ).toBe(200)

    const createCategory = async (
      title: string,
      german?: string,
      more: Row = {}
    ) =>
      await change("", {
        type: "post_category",
        title,
        slug: title.toLowerCase(),
        ...(german && {
          translations: {
            [DE]: { slug: german.toLowerCase(), title: { value: german } },
          },
        }),
        ...more,
      })
    const category = async (title: string, german?: string, more: Row = {}) =>
      await publish(await createCategory(title, german, more))
    const createPost = async (slug: string, fields: Row = {}, more: Row = {}) =>
      await change("", { type: "post", title: slug, slug, fields, ...more })
    const livePost = async (slug: string, fields: Row = {}, more: Row = {}) =>
      await publish(await createPost(slug, fields, more))

    const visit = async (
      path: string,
      { locale, key = webshopKey }: { locale?: string; key?: string } = {}
    ): Promise<Row> =>
      await api
        .get(`/store/content/entries${path}`, {
          headers: {
            "x-publishable-api-key": key,
            ...(locale && { "x-medusa-locale": locale }),
          },
        })
        .catch(({ response }) => response)
    const slugs = async (
      query = "",
      options: Parameters<typeof visit>[1] = {}
    ): Promise<string[] | number> => {
      const { status, data } = await visit(`/post${query}`, options)
      return status === 200
        ? data.entries.map(({ slug }: Row) => slug)
        : status
    }
    const list = async (query: string): Promise<Row> =>
      (await answer(api.get(`${ENTRIES}?${query}`, admin))).data
    const run = async (
      { prototype }: new () => Updates,
      direction: "up" | "down"
    ) => {
      const queries: string[] = []
      const update: Updates = Object.assign(Object.create(prototype), {
        addSql: (query: string) => queries.push(query),
      })
      await update[direction]()
      for (const query of queries) {
        await dbConnection.raw(query)
      }
    }

    beforeEach(async () => {
      const container = getContainer()
      const { result: channels } = await createSalesChannelsWorkflow(
        container
      ).run({
        input: { salesChannelsData: [{ name: "Webshop" }, { name: "Outlet" }] },
      })
      webshop = channels[0].id
      outlet = channels[1].id
      const { result: keys } = await createApiKeysWorkflow(container).run({
        input: {
          api_keys: ["Webshop", "Both"].map((title) => ({
            title,
            type: "publishable" as const,
            created_by: "",
          })),
        },
      })
      const keyOf = (title: string) => keys.find((key) => key.title === title)!
      webshopKey = keyOf("Webshop").token
      bothKey = keyOf("Both").token
      await linkSalesChannelsToApiKeyWorkflow(container).run({
        input: { id: keyOf("Webshop").id, add: [webshop] },
      })
      await linkSalesChannelsToApiKeyWorkflow(container).run({
        input: { id: keyOf("Both").id, add: [webshop, outlet] },
      })

      const anna = { email: "anna@example.com", password: "supersecret" }
      const { authIdentity } = await container
        .resolve(Modules.AUTH)
        .register("emailpass", { body: anna })
      await createUserAccountWorkflow(container).run({
        input: {
          authIdentityId: authIdentity!.id,
          userData: { email: anna.email },
        },
      })
      const { data } = await api.post("/auth/user/emailpass", anna)
      admin = { headers: { authorization: `Bearer ${data.token}` } }

      const stores = container.resolve(Modules.STORE)
      const [{ id }] = await stores.listStores()
      await stores.updateStores(id, { supported_locales: [{ locale_code: DE }] })
    })

    it("has what it needs in the answer for a post, in two languages", async () => {
      const care = await category("Care", "Pflege")
      const news = await category("News")
      const { id } = await livePost(
        "washing",
        {
          excerpt: "Cold water",
          author: "Marta",
          date: DAY,
          categories: [news.id, care.id],
        },
        {
          translations: {
            [DE]: {
              slug: "waschen",
              title: { value: "Waschen" },
              fields: { excerpt: { value: "Kaltes Wasser" } },
            },
          },
        }
      )
      const { entry } = (await visit("/post/washing")).data
      expect(entry).toMatchObject({
        id,
        type: "post",
        title: "washing",
        fields: {
          excerpt: "Cold water",
          cover: null,
          author: "Marta",
          date: DAY,
          categories: [
            { id: news.id, title: "News", slug: "news", url: "/blog/categories/news" },
            { id: care.id, title: "Care", slug: "care", url: "/blog/categories/care" },
          ],
          hide_from_search: false,
        },
        blocks: [],
      })

      const { data } = await visit("/post", { locale: DE })
      expect(data.entries).toMatchObject([
        {
          slug: "waschen",
          title: "Waschen",
          fields: {
            excerpt: "Kaltes Wasser",
            categories: [
              { title: "News", slug: "news" },
              { title: "Pflege", slug: "pflege", url: "/blog/categories/pflege" },
            ],
          },
        },
      ])
      expect((await visit("/post_category/pflege", { locale: DE })).data).toMatchObject(
        { entry: { title: "Pflege", fields: { description: "" }, blocks: [] } }
      )
    })

    describe("The date", () => {
      const dateOf = async (slug: string) =>
        (await visit(`/post/${slug}`)).data.entry.fields.date

      it("is filled in by the first publish, and stays", async () => {
        const created = await createPost("first")
        const first = await publish(created, { today: "2026-11-30" })
        expect(first).toMatchObject({
          status: "published",
          draft: {
            revision: created.draft.revision,
            fields: { date: "2026-11-30" },
          },
        })
        const { entry: stored } = (
          await answer(api.get(`${ENTRIES}/${first.id}`, admin))
        ).data
        expect(stored.draft.fields.date).toBe("2026-11-30")

        // One that was emptied has the last one again, also after it was offline.
        const emptied = await save(first, { fields: { date: "" } })
        await change(`/${first.id}/unpublish`)
        await publish(emptied, { today: "2026-12-24" })
        expect(await dateOf("first")).toBe("2026-11-30")
      })

      it("is the day in UTC without one from the editor", async () => {
        const before = new Date().toISOString().slice(0, 10)
        await livePost("utc")
        const after = new Date().toISOString().slice(0, 10)
        expect([before, after]).toContain(await dateOf("utc"))
      })

      it("can be changed, and one in the future does not wait", async () => {
        const first = await livePost("later", { date: "2999-01-01" })
        expect(await dateOf("later")).toBe("2999-01-01")
        await publish(await save(first, { fields: { date: DAY } }))
        expect(await dateOf("later")).toBe(DAY)
      })

      it("is refused in another form", async () => {
        const { id, draft } = await createPost("odd")
        for (const today of ["yesterday", "2026-02-30", "", 5]) {
          const { status } = await post(`/${id}/publish`, {
            revision: draft.revision,
            today,
          })
          expect({ today, status }).toEqual({ today, status: 400 })
        }
      })

      it("is not that of the post in a copy", async () => {
        const care = await category("Care")
        const { id } = await livePost("one", {
          date: DAY,
          author: "Marta",
          categories: [care.id],
        })
        const copy = await change(`/${id}/duplicate`)
        expect(copy.draft.fields).toMatchObject({
          date: "",
          author: "Marta",
          categories: [care.id],
        })
      })

      it("is a day, also for code of the store", async () => {
        const { id, draft } = await createPost("odd")
        await expect(
          storefrontStudioPublishEntryWorkflow(getContainer()).run({
            input: {
              id,
              revision: draft.revision,
              user_id: null,
              today: "2026-12-12T10:00:00Z",
            },
          })
        ).rejects.toMatchObject({
          // In older versions of Medusa, a workflow rejects with an object that is no `Error`.
          message: expect.stringContaining("`today` must be a day"),
        })
      })

      it("is empty again when a later step of the publish fails", async () => {
        const care = await createCategory("Care")
        await remove(care)
        const { id, draft } = await createPost("undone", {
          categories: [care.id],
        })
        await expect(
          failingPublishWorkflow(getContainer()).run({
            input: { id, revision: draft.revision, user_id: null },
          })
        ).rejects.toMatchObject({
          message: expect.stringContaining("A later step"),
        })
        expect((await visit("/post/undone")).status).toBe(404)
        const { rows } = await dbConnection.raw(
          "select * from storefront_studio_post"
        )
        expect(rows).toEqual([])
        const { entry } = (
          await answer(api.get(`${ENTRIES}/${id}`, admin))
        ).data
        expect(entry.draft).toEqual({ ...draft, saved_at: expect.any(String) })
        // The same revision can still be published.
        await change(`/${id}/publish`, { revision: draft.revision })
        expect((await visit("/post/undone")).status).toBe(200)
      })

      it("is empty again before an event says that the post is gone", async () => {
        const { id, draft } = await createPost("undone")
        const bus = getContainer().resolve(Modules.EVENT_BUS)
        const emit = bus.emit.bind(bus)
        /** How many posts are live for everyone else, when it is told that one is gone. */
        const left: number[] = []
        meanwhile = async () => {
          jest.spyOn(bus, "emit").mockImplementation(async (...args) => {
            for (const { name } of [args[0]].flat() as Row[]) {
              if (name.endsWith("storefront-studio-post.deleted")) {
                const { rows } = await dbConnection.raw(
                  "select id from storefront_studio_post"
                )
                left.push(rows.length)
              }
            }
            return await emit(...args)
          })
        }
        try {
          await expect(
            failingPublishWorkflow(getContainer()).run({
              input: { id, revision: draft.revision, user_id: null },
            })
          ).rejects.toMatchObject({
            message: expect.stringContaining("A later step"),
          })
        } finally {
          jest.restoreAllMocks()
          meanwhile = async () => undefined
        }
        expect(left).toEqual([0])
      })
    })

    describe("The list of a storefront", () => {
      it("is in the order of the dates, whatever was published last", async () => {
        const old = await livePost("old", { date: "2025-01-01" })
        await livePost("newest", { date: "2026-06-01" })
        await livePost("same-day-first", { date: "2026-01-01" })
        await livePost("same-day-second", { date: "2026-01-01" })
        await createPost("draft", { date: "2026-12-01" })
        await publish(await save(old, { title: "Old, again" }))

        const all = ["newest", "same-day-second", "same-day-first", "old"]
        expect(await slugs()).toEqual(all)
        expect(await slugs("?limit=2")).toEqual(all.slice(0, 2))
        const { data } = await visit("/post?limit=2&offset=2")
        expect(data).toMatchObject({ count: 4, offset: 2, limit: 2 })
        expect(data.entries.map(({ slug }: Row) => slug)).toEqual(all.slice(2))
      })

      it("has only those of a category, by its address in the language", async () => {
        const care = await category("Care", "Pflege")
        const news = await category("News")
        await livePost("both", { date: "2026-01-02", categories: [news.id, care.id] })
        await livePost("care-only", { date: "2026-01-01", categories: [care.id] })
        await livePost("none", { date: "2026-01-03" })
        await livePost(
          "not-german",
          { date: "2026-01-04", categories: [care.id] },
          { translations: { [DE]: { is_enabled: false } } }
        )

        expect(await slugs("?category=care")).toEqual([
          "not-german",
          "both",
          "care-only",
        ])
        expect((await visit("/post?category=care&limit=1&offset=1")).data).toMatchObject(
          { count: 3, entries: [{ slug: "both" }] }
        )
        expect(await slugs("?category=news")).toEqual(["both"])
        expect(await slugs("?category=pflege", { locale: DE })).toEqual([
          "both",
          "care-only",
        ])
        // An address counts only in its own language.
        expect(await slugs("?category=pflege")).toBe(404)
        expect(await slugs("?category=care", { locale: DE })).toBe(404)
        expect(await slugs("?category=nothing")).toBe(404)
        expect(await slugs("?category=")).toBe(404)
        expect(await slugs("?category=%00")).toBe(404)
      })

      it("takes the category for posts only", async () => {
        for (const type of ["page", "post_category", "shop_location"]) {
          const { status } = await visit(`/${type}?category=care`)
          expect({ type, status }).toEqual({ type, status: 400 })
        }
      })

      it("keeps to the channels of the key, for posts and categories", async () => {
        const care = await category("Care", undefined, {
          sales_channel_ids: [outlet],
        })
        const news = await category("News", undefined, {
          sales_channel_ids: [webshop],
        })
        await livePost("everywhere", { date: DAY, categories: [care.id, news.id] })
        await livePost(
          "in-outlet",
          { date: DAY, categories: [care.id] },
          { sales_channel_ids: [outlet] }
        )
        const titles = async (key: string) =>
          (
            await visit("/post/everywhere", { key })
          ).data.entry.fields.categories.map(({ title }: Row) => title)

        expect(await slugs()).toEqual(["everywhere"])
        expect(await titles(webshopKey)).toEqual(["News"])
        expect(await slugs("?category=care")).toBe(404)
        expect(await titles(bothKey)).toEqual(["Care", "News"])
        expect(await slugs("?category=care", { key: bothKey })).toEqual([
          "in-outlet",
          "everywhere",
        ])
      })
    })

    describe("A category", () => {
      const ofPost = async () =>
        (await visit("/post/one")).data.entry.fields.categories.map(
          ({ slug }: Row) => slug
        )
      /** Waits until one change waits for a lock in the database. */
      const untilOneWaits = async () => {
        let count = 0
        for (let tries = 0; count !== 1 && tries < 100; tries++) {
          await new Promise((resolve) => setTimeout(resolve, 50))
          const { rows } = await dbConnection.raw(
            `select count(*)::int as count from pg_stat_activity
             where datname = current_database() and wait_event_type = 'Lock'`
          )
          count = rows[0].count
        }
        expect(count).toBe(1)
      }
      /** The table: a post, a category and its place. */
      const stored = async (): Promise<[string, string, number][]> => {
        const { rows } = await dbConnection.raw(
          `select entry_id, category_id, rank
           from storefront_studio_post_in_category order by entry_id, rank`
        )
        return rows.map(({ entry_id, category_id, rank }: Row) => [
          entry_id,
          category_id,
          rank,
        ])
      }

      it("is gone from its posts and as a filter while it is not live", async () => {
        const care = await category("Care")
        const news = await category("News")
        await livePost("one", { categories: [care.id, news.id] })
        expect(await ofPost()).toEqual(["care", "news"])

        await change(`/${care.id}/unpublish`)
        expect(await ofPost()).toEqual(["news"])
        expect(await slugs()).toEqual(["one"])
        expect(await slugs("?category=care")).toBe(404)

        // The post had it all the time.
        await publish(care)
        expect(await ofPost()).toEqual(["care", "news"])
        expect(await slugs("?category=care")).toEqual(["one"])
      })

      it("is gone from its posts at once when it is deleted", async () => {
        const care = await category("Care")
        const news = await category("News")
        const one = await livePost("one", { categories: [care.id, news.id] })
        await remove(care)
        expect(await ofPost()).toEqual(["news"])
        expect(await slugs("?category=care")).toBe(404)

        // A draft that still names it is published without it.
        const again = await publish(await save(one, { title: "Again" }))
        expect(again).toMatchObject({
          status: "published",
          draft: { fields: { categories: [news.id] } },
        })
        expect(await stored()).toEqual([[one.id, news.id, 0]])
      })

      it("is in the table in the order of the post, and only while that is live", async () => {
        const care = await category("Care")
        const news = await category("News")
        const tips = await category("Tips")
        const one = await livePost("one", { categories: [care.id, news.id] })
        expect(await stored()).toEqual([
          [one.id, care.id, 0],
          [one.id, news.id, 1],
        ])

        const again = await publish(
          await save(one, { fields: { categories: [tips.id, news.id, care.id] } })
        )
        expect(await ofPost()).toEqual(["tips", "news", "care"])
        expect((await visit("/post")).data.entries[0].fields.categories).toEqual(
          (await visit("/post/one")).data.entry.fields.categories
        )
        await change(`/${again.id}/unpublish`)
        expect(await stored()).toEqual([])

        await publish(again)
        await remove(again)
        expect(await stored()).toEqual([])
      })

      it("is back on its posts after a publish that fails, unless it is deleted", async () => {
        const care = await category("Care")
        const news = await category("News")
        const one = await livePost("one", { categories: [care.id, news.id] })
        const fail = async ({ id, draft }: Row) => {
          const { errors } = await failingPublishWorkflow(getContainer()).run({
            input: { id, revision: draft.revision, user_id: null },
            throwOnError: false,
          })
          expect(errors).toHaveLength(1)
        }

        const none = await save(one, { fields: { categories: [] } })
        await fail(none)
        expect(await ofPost()).toEqual(["care", "news"])

        meanwhile = async () => await remove(care)
        try {
          await fail(none)
        } finally {
          meanwhile = async () => undefined
        }
        expect(await ofPost()).toEqual(["news"])
        expect(await stored()).toEqual([[one.id, news.id, 1]])
      })

      it("is left out of a publish that waits for its delete", async () => {
        const care = await category("Care")
        const news = await category("News")
        const one = await createPost("one", { categories: [care.id, news.id] })
        const holder = await dbConnection.transaction()
        await holder.raw(
          "select id from storefront_studio_entry where id = ? for update",
          [care.id]
        )
        // It has seen that the category is there, and waits for it.
        const publishing = publish(one)
        await untilOneWaits()
        await holder.raw("delete from storefront_studio_entry where id = ?", [
          care.id,
        ])
        await holder.commit()

        expect((await publishing).status).toBe("published")
        expect(await ofPost()).toEqual(["news"])
        expect(await stored()).toEqual([[one.id, news.id, 1]])
      })

      it("is moved from the row of each post by the update to this table", async () => {
        const care = await category("Care")
        const news = await category("News")
        const gone = await createCategory("Gone")
        const one = await livePost("one", { categories: [news.id, care.id] })
        const two = await livePost("two", { categories: [care.id] })
        await livePost("none")
        await createPost("draft", { categories: [care.id] })
        await run(toJoinTable, "down")
        // As it was before: the id of a category that was deleted stayed, and a
        // page is none.
        await dbConnection.raw(
          `update storefront_studio_post set categories = ? || categories
           where entry_id = ?`,
          [[gone.id, two.id], one.id]
        )
        await dbConnection.raw("delete from storefront_studio_entry where id = ?", [
          gone.id,
        ])
        await run(toJoinTable, "up")

        expect(await stored()).toEqual(
          expect.arrayContaining([
            [one.id, news.id, 2],
            [one.id, care.id, 3],
            [two.id, care.id, 0],
          ])
        )
        expect(await stored()).toHaveLength(3)
        expect(await ofPost()).toEqual(["news", "care"])
        expect(await slugs("?category=care")).toEqual(["two", "one"])
      })

      it("is refused by the database when it is not there", async () => {
        const one = await livePost("one")
        await expect(
          dbConnection.raw(
            `insert into storefront_studio_post_in_category
               (id, entry_id, category_id, rank) values ('a', ?, 'nobody', 0)`,
            [one.id]
          )
        ).rejects.toMatchObject({ code: "23503" })
      })

      it("is off in a language for its posts too", async () => {
        const care = await category("Care", undefined, {
          translations: { [DE]: { is_enabled: false } },
        })
        await livePost("one", { categories: [care.id] })
        expect(await ofPost()).toEqual(["care"])
        const german = await visit("/post/one", { locale: DE })
        expect(german.data.entry.fields.categories).toEqual([])
        expect(await slugs("?category=care", { locale: DE })).toBe(404)
      })

      it("cannot be another content, and a draft has each once", async () => {
        const page = await change("", { type: "page", title: "P", slug: "p" })
        const one = await createPost("one", { categories: [page.id] })
        const published = await publish(one)
        expect(published.draft.fields.categories).toEqual([])

        const { revision } = published.draft
        for (const [categories, code] of [
          [["a", "a"], "duplicate_id"],
          ["a", "invalid_type"],
          [[1], "invalid_type"],
          [["a".repeat(101)], "invalid_id"],
          [Array.from({ length: 101 }, (_, i) => `a${i}`), "too_many_items"],
        ]) {
          const { status, data } = await post(`/${one.id}`, {
            revision,
            title: "One",
            slug: "one",
            fields: { categories },
            translations: {},
            blocks: [],
          })
          expect({ status, errors: data.errors }).toMatchObject({
            status: 400,
            errors: [{ path: "fields.categories", code }],
          })
        }
      })

      it("has no blocks", async () => {
        const { status, data } = await post("", {
          type: "post_category",
          title: "Care",
          slug: "care",
          blocks: [{ type: "rich_text", fields: {} }],
        })
        expect({ status, code: data.errors?.[0].code }).toMatchObject({
          status: 400,
        })
      })
    })

    it("can be what a link and an item of a menu lead to", async () => {
      const care = await category("Care", "Pflege")
      const one = await livePost("one")
      const button = (link: string) => ({
        type: "call_to_action",
        fields: { heading: "More", button_label: "More", button_link: link },
      })
      await publish(
        await change("", {
          type: "page",
          title: "Home",
          slug: "home",
          blocks: [
            button(`post:${one.id}`),
            button(`post_category:${care.id}`),
          ],
        })
      )
      const links = async (locale?: string) =>
        (await visit("/page/home", { locale })).data.entry.blocks.map(
          ({ fields }: Row) => fields.button_link
        )
      expect(await links()).toEqual([
        { url: "/blog/one" },
        { url: "/blog/categories/care" },
      ])
      expect(await links(DE)).toEqual([
        { url: "/blog/one" },
        { url: "/blog/categories/pflege" },
      ])
      const menu = await change("", { type: "menu", role: "header" })
      await publish(
        await save(menu, {
          title: "Header",
          fields: {
            items: [`post:${one.id}`, `post_category:${care.id}`].map(
              (link) => ({ fields: { label: "", link, depth: 0 } })
            ),
          },
        })
      )
      const items = async () =>
        (
          await answer(
            api.get("/store/content/menus/header", {
              headers: {
                "x-publishable-api-key": webshopKey,
                "x-medusa-locale": DE,
              },
            })
          )
        ).data.menu.items.map(({ label, link }: Row) => [label, link.url])
      expect(await items()).toEqual([
        ["one", "/blog/one"],
        ["Pflege", "/blog/categories/pflege"],
      ])
      await change(`/${one.id}/unpublish`)
      expect((await links())[0]).toBeNull()
      expect(await items()).toHaveLength(1)
    })

    it("shows the draft of a post in a preview, with its live categories", async () => {
      const care = await category("Care")
      const draft = await createCategory("Draft")
      const { id } = await createPost("one", { categories: [draft.id, care.id] })
      const { token } = (await post(`/${id}/preview-token`)).data
      const { data } = await answer(
        api.get(`/store/content/preview/${id}`, {
          headers: {
            "x-publishable-api-key": webshopKey,
            "x-storefront-studio-preview-token": token,
          },
        })
      )
      expect(data.entry).toMatchObject({
        type: "post",
        fields: { date: null, categories: [{ slug: "care" }] },
      })
    })

    describe("The list of the admin", () => {
      const titles = async (query: string) =>
        (await list(query)).entries.map(({ draft }: Row) => draft.title)

      it("has what it shows of each post, and orders by the date", async () => {
        const care = await category("Care")
        await livePost("middle", { date: "2026-05-01", categories: [care.id] })
        const service: StorefrontStudioService = getContainer().resolve(
          STOREFRONT_STUDIO_MODULE
        )
        const cover = await service.createImage({
          id: "sfimage_cover",
          file_id: "file_cover",
          url: "https://files.example.com/cover.png",
          name: "cover.png",
          type: "image/png",
          size: 70,
          width: 1,
          height: 1,
          created_by: null,
        })
        await createPost("undated", {
          excerpt: "Not in the list",
          author: "Marta",
          cover: cover.id,
        })
        await livePost("newest", { date: "2026-06-01" })

        const { entries } = await list("type=post&order=-date")
        expect(
          entries.map(({ draft, post_count, image_url }: Row) => ({
            title: draft.title,
            fields: draft.fields,
            item_count: draft.item_count,
            post_count,
            image_url,
          }))
        ).toEqual(
          [
            {
              title: "undated",
              fields: { cover: cover.id, author: "Marta" },
              image_url: cover.url,
            },
            { title: "newest", fields: { date: "2026-06-01" } },
            {
              title: "middle",
              fields: { date: "2026-05-01", categories: [care.id] },
            },
          ].map(({ fields, ...row }) => ({
            image_url: null,
            ...row,
            fields: { cover: "", author: "", date: "", categories: [], ...fields },
            item_count: null,
            post_count: null,
          }))
        )
        expect(await titles("type=post&order=date")).toEqual([
          "middle",
          "newest",
          "undated",
        ])
      })

      it("finds the posts of a category, by their drafts", async () => {
        const care = await category("Care")
        const news = await category("News")
        const one = await livePost("one", { categories: [care.id, news.id] })
        await createPost("two", { categories: [care.id] })
        await createPost("three")
        const inCare = () => titles(`category_id=${care.id}&order=title`)
        expect(await inCare()).toEqual(["one", "two"])
        expect(
          await titles(`category_id[]=${news.id}&category_id[]=x`)
        ).toEqual(["one"])

        const counts = async () =>
          (await list("type=post_category&order=title")).entries.map(
            ({ draft, post_count }: Row) => [draft.title, post_count]
          )
        expect(await counts()).toEqual([
          ["Care", 2],
          ["News", 1],
        ])
        await save(one, { fields: { categories: [news.id] } })
        expect(await inCare()).toEqual(["two"])
        expect(await counts()).toEqual([
          ["Care", 1],
          ["News", 1],
        ])
      })

      it("reads columns that an update fills as a save does", async () => {
        const care = await category("Care", "Pflege")
        const post = await livePost(
          "one",
          { categories: [care.id], date: DAY },
          {
            sales_channel_ids: [webshop],
            translations: { [DE]: { slug: "eins" } },
            blocks: [
              {
                type: "faq",
                fields: {
                  questions: [
                    { fields: { question: "Warm?", answer: "Cold." } },
                  ],
                },
              },
            ],
          }
        )
        await change(`/${post.id}/schedule`, {
          revision: post.draft.revision,
          starts_at: "2099-01-01T00:00:00.000Z",
        })
        const settings = await change("", { type: "settings" })
        await change(`/${settings.id}`, {
          revision: settings.draft.revision,
          fields: {
            site_name: "Shop",
            social_links: [{ fields: { link: "https://a.com" } }],
          },
        })
        const stored = async () => {
          const { rows: versions } = await dbConnection.raw(
            `select v.id, e.type, v.status, v.sales_channel_ids, v.date, v.entry_ids,
               array(select unnest(v.block_ids) order by 1) as block_ids
             from storefront_studio_entry_version v
             join storefront_studio_entry e on e.id = v.entry_id
             order by v.id`
          )
          const { rows: translations } = await dbConnection.raw(
            "select id, slug from storefront_studio_entry_translation order by id"
          )
          return { versions, translations }
        }
        const before = await stored()
        const [draft] = before.versions.filter(
          ({ type, status }: Row) => type === "post" && status === "draft"
        )
        const [block] = post.draft.blocks
        expect(draft).toMatchObject({
          sales_channel_ids: [webshop],
          date: DAY,
          entry_ids: [care.id],
          block_ids: [block.id, block.fields.questions[0].id].sort(),
        })
        expect(before.translations.map(({ slug }: Row) => slug)).toEqual(
          expect.arrayContaining(["eins", "pflege"])
        )
        expect(before.versions.map(({ status }: Row) => status)).toContain(
          "scheduled"
        )

        await run(toColumns, "down")
        // Content that no version of the plugin writes does not stop the update.
        await dbConnection.raw(
          `insert into storefront_studio_entry_version
             (id, entry_id, status, number, revision, title, slug, content)
           select 'odd_' || n, ?, 'published', 100 + n, 1, '', '', content::jsonb
           from unnest(?::text[]) with ordinality odd(content, n)`,
          [
            post.id,
            [
              "{}",
              '{"blocks":null,"fields":null,"sales_channel_ids":null}',
              '{"blocks":[null,{"id":"kept","fields":{"date":1,"a":["x"]}}],"fields":{"categories":"x","date":1}}',
            ],
          ]
        )
        await run(toColumns, "up")

        const after = await stored()
        const empty = { sales_channel_ids: null, date: null, entry_ids: [] }
        expect(
          after.versions.filter(({ id }: Row) => id.startsWith("odd_"))
        ).toMatchObject([
          { ...empty, block_ids: [] },
          { ...empty, block_ids: [] },
          { ...empty, block_ids: ["kept"] },
        ])
        expect({
          ...after,
          versions: after.versions.filter(
            ({ id }: Row) => !id.startsWith("odd_")
          ),
        }).toEqual(before)
      })

      it("has the description of a category", async () => {
        await createCategory("Care", undefined, {
          fields: { description: "Looking after linen", seo_title: "x" },
        })
        const { entries } = await list("type=post_category")
        expect(entries[0].draft.fields).toEqual({
          description: "Looking after linen",
        })
      })
    })
  },
})
