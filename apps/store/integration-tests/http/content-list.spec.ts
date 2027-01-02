import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/framework/utils"
import {
  createSalesChannelsWorkflow,
  createUserAccountWorkflow,
} from "@medusajs/medusa/core-flows"

jest.setTimeout(120 * 1000)

const URL = "/admin/content/entries"

medusaIntegrationTestRunner({
  testSuite: ({ api, dbConnection, getContainer }) => {
    let admin: { headers: Record<string, string> }

    /** The answer to a request, also when it is an error. */
    const list = async (params: Record<string, unknown> = {}) =>
      await api
        .get(URL, { ...admin, params })
        .catch(({ response }) => response)
    const post = async (path: string, body: object) => {
      const { status, data } = await api
        .post(`${URL}${path}`, body, admin)
        .catch(({ response }) => response)
      expect({ status, errors: data.errors }).toEqual({ status: 200 })
      return data.entry
    }

    const create = async (title: string, body: object = {}) =>
      await post("", { type: "page", title, ...body })
    /** A page that is live. */
    const createLive = async (title: string, slug: string) => {
      const { id } = await create(title, { slug })
      return await post(`/${id}/publish`, { revision: 1 })
    }

    /** The titles in the answer, with the number of entries on all pages. */
    const titles = async (params: Record<string, unknown>) => {
      const { status, data } = await list(params)
      expect({ status, message: data.message }).toEqual({ status: 200 })
      return [data.count, data.entries.map(({ draft }) => draft.title)]
    }

    /** Gives a page's times, which a request cannot choose. */
    const setTimes = async (id: string, created: string, saved: string) => {
      await dbConnection.raw(
        "update storefront_studio_entry set created_at = ? where id = ?",
        [created, id]
      )
      await dbConnection.raw(
        `update storefront_studio_entry_version set updated_at = ?
         where entry_id = ? and status = 'draft'`,
        [saved, id]
      )
    }

    beforeEach(async () => {
      const email = "anna@example.com"
      const password = "supersecret"
      const { authIdentity } = await getContainer()
        .resolve(Modules.AUTH)
        .register("emailpass", { body: { email, password } })
      await createUserAccountWorkflow(getContainer()).run({
        input: {
          authIdentityId: authIdentity!.id,
          userData: { email, first_name: "Anna" },
        },
      })
      const { data } = await api.post("/auth/user/emailpass", {
        email,
        password,
      })
      admin = { headers: { authorization: `Bearer ${data.token}` } }
    })

    describe("an entry", () => {
      it("has what visitors see beside its draft", async () => {
        const { id } = await createLive("Old", "old")
        const saved = await post(`/${id}`, {
          revision: 1,
          title: "New",
          slug: "new",
        })
        await create("Not live", { slug: "not-live" })

        const { data } = await list()

        expect(data.entries).toMatchObject([
          { status: "draft", live: null, draft: { slug: "not-live" } },
          {
            id,
            status: "changed",
            created_at: saved.created_at,
            live: { title: "Old", slug: "old" },
            draft: {
              title: "New",
              slug: "new",
              saved_at: saved.draft.saved_at,
            },
          },
        ])
        // The answer with one entry has the same but the status, and more.
        const { data: one } = await api.get(`${URL}/${id}`, admin)
        const {
          medusa_edits: _edits,
          old_addresses: _addresses,
          draft,
          ...rest
        } = one.entry
        const {
          fields: _fields,
          translations: _translations,
          blocks: _blocks,
          ...summary
        } = draft
        expect(data.entries[1]).toEqual({
          ...rest,
          draft: { ...summary, item_count: null, fields: {} },
          translation_status: expect.any(Array),
          post_count: null,
          image_url: null,
        })
      })

      it("is never half old and half new", async () => {
        const { id } = await createLive("Old", "old")
        await post(`/${id}`, { revision: 1, title: "New", slug: "new" })
        // Lets the request read the entry, and then makes it wait for the draft.
        const publisher = await dbConnection.transaction()
        await publisher.raw(
          "lock table storefront_studio_entry_version in access exclusive mode"
        )
        const request = api.get(`${URL}/${id}`, admin)
        let waiting = 0
        for (let tries = 0; waiting < 1 && tries < 100; tries++) {
          await new Promise((resolve) => setTimeout(resolve, 50))
          const { rows } = await dbConnection.raw(
            `select count(*)::int as count from pg_stat_activity
             where datname = current_database() and wait_event_type = 'Lock'`
          )
          waiting = rows[0].count
        }
        // What a publish of the draft writes.
        await publisher.raw(
          "update storefront_studio_entry set title = 'New', slug = 'new' where id = ?",
          [id]
        )
        await publisher.raw(
          `insert into storefront_studio_entry_version
             (id, entry_id, number, status, revision, title, slug, entry_ids, block_ids, content)
           select 'sfver_new', entry_id, 2, 'published', revision, title, slug, entry_ids, block_ids, content
           from storefront_studio_entry_version
           where entry_id = ? and status = 'draft'`,
          [id]
        )
        await publisher.commit()

        const { data } = await request

        expect(waiting).toBe(1)
        expect(data.entry).toMatchObject({
          status: "changed",
          live: { title: "Old", slug: "old" },
        })
        expect((await api.get(`${URL}/${id}`, admin)).data.entry).toMatchObject({
          status: "published",
          live: { title: "New", slug: "new" },
        })
      })

      it("is offline again without its live title and address", async () => {
        const { id } = await createLive("About", "about")
        await post(`/${id}/unpublish`, {})

        expect((await list()).data.entries).toMatchObject([
          { id, status: "draft", published_at: null, live: null },
        ])
      })
    })

    describe("filters", () => {
      it("find entries by id", async () => {
        const a = await create("A")
        const b = await create("B")
        await create("C")

        expect(await titles({ id: a.id })).toEqual([1, ["A"]])
        expect(await titles({ id: [a.id, b.id] })).toEqual([2, ["B", "A"]])
        expect(await titles({ id: a.id, q: "B" })).toEqual([0, []])
        expect(await titles({ id: "nope" })).toEqual([0, []])
        // More than a query string's array has by default.
        const many = Array.from({ length: 30 }, (_, index) => `nope_${index}`)
        expect(await titles({ id: [...many, a.id] })).toEqual([1, ["A"]])
      })

      it("take at most 100 values, each counted once", async () => {
        const { id } = await create("A")
        const ids = Array.from({ length: 99 }, (_, index) => `nope_${index}`)

        expect(await titles({ id: [...ids, id, id, id] })).toEqual([1, ["A"]])
        expect(
          await titles({ status: Array.from({ length: 150 }, () => "draft") })
        ).toEqual([1, ["A"]])
        for (const name of ["id", "sales_channel_id"]) {
          const { status, data } = await list({ [name]: [...ids, id, "more"] })
          expect(status).toBe(400)
          expect(data.message).toContain("at most 100 values")
        }
      })

      it("find entries by status, also after another publish", async () => {
        await create("Draft")
        await createLive("Published", "published")
        const { id } = await createLive("Changed", "changed")
        await post(`/${id}`, { revision: 1, title: "Changed", slug: "changed" })

        expect(await titles({ status: "draft" })).toEqual([1, ["Draft"]])
        expect(await titles({ status: "published" })).toEqual([
          1,
          ["Published"],
        ])
        expect(await titles({ status: "changed" })).toEqual([1, ["Changed"]])
        expect(await titles({ status: ["draft", "changed"] })).toEqual([
          2,
          ["Changed", "Draft"],
        ])
        expect(
          await titles({ status: ["draft", "published", "changed"] })
        ).toMatchObject([3, {}])
        expect(await titles({ status: "changed", q: "publ" })).toEqual([0, []])

        await post(`/${id}/publish`, { revision: 2 })

        expect(await titles({ status: "changed" })).toEqual([0, []])
        const { data } = await list({ status: "published", order: "title" })
        expect(data).toMatchObject({
          count: 2,
          entries: [
            { status: "published", draft: { title: "Changed" } },
            { status: "published", draft: { title: "Published" } },
          ],
        })

        // A restore copies an old version into a new revision.
        await post(`/${id}/versions/1/restore`, { revision: 2 })
        expect(await titles({ status: "changed" })).toEqual([1, ["Changed"]])
        await post(`/${id}/unpublish`, {})
        expect(await titles({ status: "draft" })).toEqual([
          2,
          ["Changed", "Draft"],
        ])
      })

      it("find the drafts that include a sales channel", async () => {
        const { result } = await createSalesChannelsWorkflow(
          getContainer()
        ).run({
          input: { salesChannelsData: [{ name: "Web" }, { name: "Shop" }] },
        })
        const [web, shop] = result.map(({ id }) => id)
        const older = await create("Older than channels")
        await create("All")
        await create("Web", { sales_channel_ids: [web] })
        await create("Both", { sales_channel_ids: [web, shop] })
        await create("None", { sales_channel_ids: [] })
        await dbConnection.raw(
          `update storefront_studio_entry_version
           set content = content - 'sales_channel_ids' where entry_id = ?`,
          [older.id]
        )

        for (const [sales_channel_id, found] of [
          [shop, ["All", "Both", "Older than channels"]],
          [web, ["All", "Both", "Older than channels", "Web"]],
          [[web, shop], ["All", "Both", "Older than channels", "Web"]],
          ["nope", ["All", "Older than channels"]],
        ]) {
          expect(await titles({ sales_channel_id, order: "title" })).toEqual([
            found.length,
            found,
          ])
        }
        expect(await titles({ sales_channel_id: web, q: "bo" })).toEqual([
          1,
          ["Both"],
        ])

        const { data } = await list({ order: "title" })
        expect(
          data.entries.map(({ draft }) => [draft.title, draft.sales_channel_ids])
        ).toEqual([
          ["All", null],
          ["Both", [web, shop]],
          ["None", []],
          ["Older than channels", null],
          ["Web", [web]],
        ])
      })

      it("look at the draft's channels, not at the live ones", async () => {
        const { result } = await createSalesChannelsWorkflow(
          getContainer()
        ).run({
          input: { salesChannelsData: [{ name: "Web" }, { name: "Shop" }] },
        })
        const [web, shop] = result.map(({ id }) => id)
        const { id } = await createLive("About", "about")
        await post(`/${id}`, {
          revision: 1,
          title: "About",
          slug: "about",
          sales_channel_ids: [web],
        })

        expect(await titles({ sales_channel_id: web })).toEqual([1, ["About"]])
        expect(await titles({ sales_channel_id: shop })).toEqual([0, []])
      })

      it("find entries by when they were created and last saved", async () => {
        for (const [title, created, saved] of [
          ["First", "2026-01-01T10:00:00.000Z", "2026-03-03T10:00:00.000Z"],
          ["Second", "2026-01-02T10:00:00.000Z", "2026-03-02T10:00:00.000Z"],
          ["Third", "2026-01-03T10:00:00.000Z", "2026-03-01T10:00:00.000Z"],
        ]) {
          await setTimes((await create(title)).id, created, saved)
        }
        const second = "2026-01-02T10:00:00.000Z"
        const created = async (filter: object, more: object = {}) =>
          (await titles({ created_at: filter, order: "title", ...more }))[1]

        expect(await created({ $gte: second })).toEqual(["Second", "Third"])
        expect(await created({ $gt: second })).toEqual(["Third"])
        expect(await created({ $lte: second })).toEqual(["First", "Second"])
        expect(await created({ $lt: second })).toEqual(["First"])
        expect(await created({ $gt: "2026-01-02", $lt: "2026-01-03" })).toEqual(
          ["Second"]
        )
        // The same moment in another time zone.
        expect(await created({ $lt: "2026-01-02T12:00:00+02:00" })).toEqual([
          "First",
        ])
        expect(await created({ $gte: second }, { q: "thi" })).toEqual(["Third"])

        expect(
          await titles({ updated_at: { $gte: "2026-03-02T10:00:00Z" } })
        ).toEqual([2, ["First", "Second"]])
        expect(
          await titles({ updated_at: { $lt: "2026-03-02T10:00:00Z" } })
        ).toEqual([1, ["Third"]])
        expect(
          await titles({ updated_at: { $gte: "2026-03-02T10:00:00Z" }, q: "ir" })
        ).toEqual([1, ["First"]])
        expect(
          await titles({
            created_at: { $gt: "2026-01-01T10:00:00Z" },
            updated_at: { $gt: "2026-03-01T10:00:00Z" },
          })
        ).toEqual([1, ["Second"]])
      })

      it("compare with the times that the answers have", async () => {
        const { created_at, draft } = await create("About")

        expect(
          await titles({
            created_at: { $gte: created_at, $lte: created_at },
            updated_at: { $gte: draft.saved_at, $lte: draft.saved_at },
          })
        ).toEqual([1, ["About"]])
        expect(await titles({ created_at: { $gt: created_at } })).toEqual([
          0,
          [],
        ])
        expect(await titles({ updated_at: { $gt: draft.saved_at } })).toEqual([
          0,
          [],
        ])
      })

      it("count and page only what they find", async () => {
        for (const title of ["A", "B", "C"]) {
          await create(`Draft ${title}`)
          await createLive(`Live ${title}`, `live-${title.toLowerCase()}`)
        }
        const page = { status: "published", order: "title", limit: 2 }

        expect(await titles(page)).toEqual([3, ["Live A", "Live B"]])
        expect(await titles({ ...page, offset: 2 })).toEqual([3, ["Live C"]])
        expect(await titles({ ...page, offset: 4 })).toEqual([3, []])
        expect(await titles({ ...page, type: "post" })).toEqual([0, []])
      })
    })

    describe("sorting", () => {
      it("takes capitals and small letters as the same", async () => {
        for (const title of ["banana", "Cherry", "apple", "Banana split"]) {
          await create(title)
        }
        const sorted = ["apple", "banana", "Banana split", "Cherry"]

        expect(await titles({ order: "title" })).toEqual([4, sorted])
        expect(await titles({ order: "-title" })).toEqual([
          4,
          [...sorted].reverse(),
        ])
      })

      it("goes by when an entry was created or last saved", async () => {
        await setTimes((await create("A")).id, "2026-01-01", "2026-02-03")
        await setTimes((await create("B")).id, "2026-01-02", "2026-02-01")
        await setTimes((await create("C")).id, "2026-01-03", "2026-02-02")

        for (const [order, expected] of [
          ["created_at", ["A", "B", "C"]],
          ["-created_at", ["C", "B", "A"]],
          ["updated_at", ["B", "C", "A"]],
          ["-updated_at", ["A", "C", "B"]],
          [undefined, ["A", "C", "B"]],
        ]) {
          expect([order, (await titles({ order }))[1]]).toEqual([
            order,
            expected,
          ])
        }
      })

      it("keeps equal entries in one order over two pages", async () => {
        const ids: string[] = []
        for (let index = 0; index < 6; index++) {
          const { id } = await create(index % 2 ? "Same" : "same")
          await setTimes(id, "2026-01-01", "2026-02-01")
          ids.push(id)
        }

        for (const order of [
          "title",
          "-title",
          "created_at",
          "-created_at",
          "updated_at",
          "-updated_at",
        ]) {
          const pageOf = async (offset: number) =>
            (await list({ order, limit: 3, offset })).data.entries.map(
              ({ id }) => id
            )
          const pages = [...(await pageOf(0)), ...(await pageOf(3))]
          expect([...pages].sort()).toEqual([...ids].sort())
          expect([...(await pageOf(0)), ...(await pageOf(3))]).toEqual(pages)
        }
      })
    })

    it("refuses what it does not know", async () => {
      await create("About")

      for (const params of [
        { status: "live" },
        { status: ["draft", "live"] },
        { status: "" },
        { order: "slug" },
        { order: "-slug" },
        { order: "title desc" },
        { order: ["title", "created_at"] },
        { created_at: { $ne: "2026-01-01" } },
        { created_at: "2026-01-01" },
        { created_at: { $gte: "yesterday" } },
        { created_at: { $gte: "2026-02-30" } },
        { created_at: { $gte: "" } },
        // Without a time zone, it is no moment.
        { updated_at: { $lt: "2026-01-01T10:00:00" } },
        // PostgreSQL cannot take these.
        { updated_at: { $lt: "0000-01-01" } },
        { updated_at: { $lt: "9999-12-31T23:59:59-10:00" } },
        { id: "\0" },
        { sales_channel_id: ["\0"] },
        { channel: "web" },
      ]) {
        const { status, data } = await list(params)
        expect({ params, status, type: data.type }).toEqual({
          params,
          status: 400,
          type: "invalid_data",
        })
      }
      expect((await list({ status: "live" })).data.message).toContain(
        "draft, published, changed"
      )
      expect(
        (await list({ created_at: { $gte: "yesterday" } })).data.message
      ).toContain("2026-12-24")
    })

    it("refuses anyone without an admin login", async () => {
      admin = { headers: {} }
      expect((await list({ status: "draft" })).status).toBe(401)
    })
  },
})
