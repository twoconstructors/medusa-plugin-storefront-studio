/** Medusa's products with a summary of their descriptions, for the admin. */
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { asValue } from "@medusajs/framework/awilix"
import { MedusaModule } from "@medusajs/framework/modules-sdk"
import { Modules, ProductStatus } from "@medusajs/framework/utils"
import {
  createSalesChannelsWorkflow,
  createUserAccountWorkflow,
  linkProductsToSalesChannelWorkflow,
} from "@medusajs/medusa/core-flows"
import { GET } from "medusa-plugin-storefront-studio/api/admin/content/products/route"

jest.setTimeout(120 * 1000)

const PRODUCTS = "/admin/content/products"
const ENTRIES = "/admin/content/entries"
const DE = "de-DE"

medusaIntegrationTestRunner({
  testSuite: ({ api, dbConnection, getContainer }) => {
    type Row = Record<string, any>
    let admin: { headers: Record<string, string> }
    let userId: string

    const products = () => getContainer().resolve(Modules.PRODUCT)

    /** The answer to a request, also when it is an error. */
    const list = async (params: object = {}): Promise<Row> =>
      await api
        .get(PRODUCTS, { ...admin, params })
        .catch(({ response }) => response)
    /** The answer to a request that has to succeed. */
    const found = async (params: object = {}): Promise<Row> => {
      const { status, data } = await list(params)
      expect({ params, status, message: data.message }).toEqual({
        params,
        status: 200,
      })
      return data
    }
    /** The titles in the answer, with the number of products on all pages. */
    const titles = async (params: object) => {
      const { count, products } = await found(params)
      return [count, products.map(({ title }) => title)]
    }
    const post = async (path: string, body: object = {}): Promise<Row> => {
      const { status, data } = await api
        .post(`${ENTRIES}${path}`, body, admin)
        .catch(({ response }) => response)
      expect({ path, status, errors: data.errors }).toEqual({
        path,
        status: 200,
      })
      return data.entry
    }

    let productCount = 0
    const addProduct = async (title: string, more: object = {}) => {
      const [{ id }] = await products().createProducts([
        {
          title,
          // No two products can share one.
          handle: `product-${++productCount}`,
          description: "Medusa's own.",
          ...more,
        },
      ])
      return id
    }
    const rich = (text: string) =>
      JSON.stringify({
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text }] }],
      })
    const describeProduct = async (product_id: string): Promise<Row> =>
      await post("", { type: "product", product_id })
    const save = async (id: string, revision: number, content: object = {}) =>
      await post(`/${id}`, {
        revision,
        fields: { description: rich("Soft linen") },
        ...content,
      })
    /** A product whose description has this status. */
    const addWithStatus = async (title: string, status: string) => {
      const productId = await addProduct(title)
      if (status !== "none") {
        const { id } = await describeProduct(productId)
        if (status !== "draft") {
          await post(`/${id}/publish`, { revision: 1 })
        }
        if (status === "changed") {
          await save(id, 1)
        }
      }
      return productId
    }

    const setCreated = async (id: string, created: string) =>
      await dbConnection.raw("update product set created_at = ? where id = ?", [
        created,
        id,
      ])

    beforeEach(async () => {
      const email = "anna@example.com"
      const password = "supersecret"
      const { authIdentity } = await getContainer()
        .resolve(Modules.AUTH)
        .register("emailpass", { body: { email, password } })
      const { result: user } = await createUserAccountWorkflow(
        getContainer()
      ).run({
        input: {
          authIdentityId: authIdentity!.id,
          userData: { email, first_name: "Anna" },
        },
      })
      userId = user.id
      const { data } = await api.post("/auth/user/emailpass", {
        email,
        password,
      })
      admin = { headers: { authorization: `Bearer ${data.token}` } }

      const stores = getContainer().resolve(Modules.STORE)
      const [{ id }] = await stores.listStores()
      await stores.updateStores(id, {
        supported_locales: ["en-US", DE].map((locale_code) => ({
          locale_code,
        })),
      })
    })

    afterEach(() => {
      jest.restoreAllMocks()
    })

    describe("a product", () => {
      it("has what is Medusa's, and a summary of its description", async () => {
        const { result: channels } = await createSalesChannelsWorkflow(
          getContainer()
        ).run({
          input: { salesChannelsData: [{ name: "Web" }, { name: "Shop" }] },
        })
        const shirt = await addProduct("Linen shirt", {
          handle: "linen-shirt",
          status: ProductStatus.PUBLISHED,
          thumbnail: "https://example.com/shirt.jpg",
        })
        for (const { id } of channels) {
          await linkProductsToSalesChannelWorkflow(getContainer()).run({
            input: { id, add: [shirt] },
          })
        }
        const { id } = await describeProduct(shirt)
        await post(`/${id}/publish`, { revision: 1 })
        const { created_at, published_at, draft } = await save(id, 1, {
          translations: {
            [DE]: { fields: { description: { value: rich("Leinen") } } },
          },
          blocks: [
            { type: "hero", fields: { heading: "Care" } },
            { type: "rich_text", fields: { content: rich("Wash cold") } },
            { type: "hero", fields: { heading: "Size" } },
          ],
        })
        const [medusas] = await products().listProducts({ id: shirt })

        expect(await found()).toEqual({
          products: [
            {
              id: shirt,
              title: "Linen shirt",
              handle: "linen-shirt",
              description: "Medusa's own.",
              thumbnail: "https://example.com/shirt.jpg",
              status: "published",
              created_at: new Date(medusas.created_at).toISOString(),
              sales_channel_ids: channels.map(({ id }) => id).sort(),
              entry: {
                id,
                type: "product",
                product_id: shirt,
                collection_id: null,
                category_id: null,
                status: "changed",
                created_at,
                published_at,
                ends_at: null,
                end_refusal: null,
                scheduled: null,
                live: { title: "", slug: "" },
                placements: [],
                draft: {
                  revision: 2,
                  title: "",
                  slug: "",
                  item_count: null,
                  sales_channel_ids: null,
                  saved_at: draft.saved_at,
                  saved_by: { id: userId, name: "Anna" },
                  fields: { description: rich("Soft linen") },
                  block_types: ["hero", "rich_text", "hero"],
                },
                post_count: null,
                image_url: null,
                translation_status: [
                  {
                    locale: DE,
                    is_enabled: true,
                    total: 4,
                    missing: 3,
                    outdated: 0,
                  },
                ],
              },
            },
          ],
          count: 1,
          offset: 0,
          limit: 20,
        })
      })

      it("without a description, a channel or texts is there too", async () => {
        const bare = await addProduct("Bare", { description: undefined })

        expect((await found()).products).toMatchObject([
          {
            id: bare,
            description: null,
            thumbnail: null,
            status: "draft",
            sales_channel_ids: [],
            entry: null,
          },
        ])
      })

      it("can be asked for by its id", async () => {
        const shirt = await addWithStatus("Shirt", "draft")
        const towel = await addWithStatus("Towel", "none")
        const { id } = (await found({ id: shirt })).products[0].entry

        expect(await titles({ id: shirt })).toEqual([1, ["Shirt"]])
        expect(await titles({ id: [shirt, towel], order: "title" })).toEqual([
          2,
          ["Shirt", "Towel"],
        ])
        expect(await titles({ id: [shirt, towel], status: "none" })).toEqual([
          1,
          ["Towel"],
        ])
        expect(await titles({ id: shirt, status: "none" })).toEqual([0, []])
        // An entry's id is not a product's.
        for (const nothing of [id, "prod_nope"]) {
          expect(await titles({ id: nothing })).toEqual([0, []])
        }
      })

      it("that is deleted is gone, also when its description is left", async () => {
        const shirt = await addWithStatus("Shirt", "published")
        await addWithStatus("Towel", "published")
        // Without an event, so its description is still there.
        await products().softDeleteProducts([shirt])

        expect(await titles({})).toEqual([1, ["Towel"]])
        expect(await titles({ status: "published" })).toEqual([1, ["Towel"]])
        expect(await titles({ id: shirt })).toEqual([0, []])
      })
    })

    describe("the filter by status", () => {
      const STATUSES = ["changed", "draft", "none", "published"]

      it("finds each status, alone and with others", async () => {
        for (const status of STATUSES) {
          await addWithStatus(status, status)
        }
        // A page is not a product.
        await post("", { type: "page", title: "About" })

        // Every combination: a bit of the number for each status.
        for (let bits = 1; bits < 2 ** STATUSES.length; bits++) {
          const status = STATUSES.filter((_, index) => bits & (1 << index))
          expect(await titles({ status, order: "title" })).toEqual([
            status.length,
            status,
          ])
        }
        expect(await titles({ status: "draft" })).toEqual([1, ["draft"]])
      })

      it("works while nothing has a description", async () => {
        await addProduct("Shirt")

        expect(await titles({ status: "none" })).toEqual([1, ["Shirt"]])
        expect(await titles({ status: ["draft", "none"] })).toEqual([
          1,
          ["Shirt"],
        ])
        expect(await titles({ status: "draft" })).toEqual([0, []])
      })

      it("follows what happens to a description", async () => {
        const shirt = await addWithStatus("Shirt", "none")
        const { id } = await describeProduct(shirt)
        const statusNow = async () => {
          const matching: string[] = []
          for (const status of STATUSES) {
            const { count, products } = await found({ status })
            if (count > 0) {
              matching.push(status)
              expect(products[0].entry?.status ?? "none").toBe(status)
            }
          }
          return matching
        }

        expect(await statusNow()).toEqual(["draft"])
        await post(`/${id}/publish`, { revision: 1 })
        expect(await statusNow()).toEqual(["published"])
        await save(id, 1)
        expect(await statusNow()).toEqual(["changed"])
        await post(`/${id}/publish`, { revision: 2 })
        expect(await statusNow()).toEqual(["published"])
        await post(`/${id}/unpublish`)
        expect(await statusNow()).toEqual(["draft"])
        await api.delete(`${ENTRIES}/${id}`, admin)
        expect(await statusNow()).toEqual(["none"])
      })
    })

    describe("the search", () => {
      it("looks where Medusa's own does", async () => {
        await addProduct("Linen shirt")
        await addProduct("Towel", { subtitle: "Of LINEN" })
        await addProduct("Cushion", {
          variants: [{ title: "Small", sku: "LINEN-1" }],
        })
        await addProduct("Lamp")

        for (const q of ["linen", "shirt linen", "nope", "lamp"]) {
          const { data } = await api.get("/admin/products", {
            ...admin,
            params: { q, order: "title" },
          })
          expect([q, ...(await titles({ q, order: "title" }))]).toEqual([
            q,
            data.count,
            data.products.map(({ title }) => title),
          ])
        }
        expect(await titles({ q: "linen", order: "title" })).toEqual([
          3,
          ["Cushion", "Linen shirt", "Towel"],
        ])
      })

      it("works together with the filter, and counts only what it finds", async () => {
        for (const kind of ["shirt", "towel"]) {
          for (const status of ["draft", "none", "published"]) {
            await addWithStatus(`${kind} ${status}`, status)
          }
        }

        expect(await titles({ q: "shirt", status: "none" })).toEqual([
          1,
          ["shirt none"],
        ])
        expect(
          await titles({ q: "towel", status: ["draft", "none"], order: "title" })
        ).toEqual([2, ["towel draft", "towel none"]])
        const page = {
          q: "shirt",
          status: ["draft", "published"],
          order: "title",
          limit: 1,
        }
        expect(await titles(page)).toEqual([2, ["shirt draft"]])
        expect(await titles({ ...page, offset: 1 })).toEqual([
          2,
          ["shirt published"],
        ])
        expect(await titles({ ...page, offset: 2 })).toEqual([2, []])
      })

      it("takes every character as it is", async () => {
        await addProduct("100% linen")
        await addProduct("100 towels")
        await addProduct("snake_case")
        await addProduct("back\\slash")
        await addProduct("What? $1 'quoted'")

        for (const [q, title] of [
          ["0%", "100% linen"],
          ["e_c", "snake_case"],
          ["\\", "back\\slash"],
          ["what?", "What? $1 'quoted'"],
          ["$1", "What? $1 'quoted'"],
          ["'quoted'", "What? $1 'quoted'"],
        ]) {
          expect([q, ...(await titles({ q }))]).toEqual([q, 1, [title]])
        }
      })
    })

    describe("the order", () => {
      it("is by title or by when a product was created", async () => {
        for (const [title, created] of [
          ["banana", "2026-01-02"],
          ["Cherry", "2026-01-01"],
          ["Apple", "2026-01-03"],
        ]) {
          await setCreated(await addProduct(title), created)
        }

        for (const [order, expected] of [
          ["title", ["Apple", "banana", "Cherry"]],
          ["-title", ["Cherry", "banana", "Apple"]],
          ["created_at", ["Cherry", "banana", "Apple"]],
          ["-created_at", ["Apple", "banana", "Cherry"]],
          [undefined, ["Apple", "banana", "Cherry"]],
        ]) {
          expect([order, ...(await titles({ order }))]).toEqual([
            order,
            3,
            expected,
          ])
        }
      })

      it("keeps equal products in one order over two pages", async () => {
        const ids: string[] = []
        for (let index = 0; index < 6; index++) {
          const id = await addProduct("Same", {
            // The search joins the variants, which must not repeat a product.
            variants: [{ title: "Same S" }, { title: "Same M" }],
          })
          await setCreated(id, "2026-01-01")
          ids.push(id)
        }

        for (const order of ["title", "-title", "created_at", "-created_at"]) {
          for (const q of [undefined, "same"]) {
            const pageOf = async (offset: number) => {
              const { count, products } = await found({
                order,
                q,
                limit: 3,
                offset,
              })
              expect(count).toBe(6)
              return products.map(({ id }) => id)
            }
            const pages = [...(await pageOf(0)), ...(await pageOf(3))]
            expect([...pages].sort()).toEqual([...ids].sort())
            expect([...(await pageOf(0)), ...(await pageOf(3))]).toEqual(pages)
          }
        }
      })
    })

    it("refuses what it does not know", async () => {
      await addProduct("Shirt")

      for (const params of [
        { status: "live" },
        { status: ["draft", "live"] },
        { status: "" },
        { order: "updated_at" },
        { order: "handle" },
        { order: ["title", "created_at"] },
        { limit: 101 },
        { limit: 0 },
        { offset: -1 },
        { id: Array.from({ length: 101 }, (_, index) => `prod_${index}`) },
        // PostgreSQL cannot take it.
        { q: "\0" },
        { id: "\0" },
        { fields: "id" },
        { type: "page" },
      ]) {
        const { status, data } = await list(params)
        expect({ params, status, type: data.type }).toEqual({
          params,
          status: 400,
          type: "invalid_data",
        })
      }
      expect((await list({ status: "live" })).data.message).toContain(
        "draft, published, changed, scheduled, schedule_failed, none"
      )
    })

    it("refuses anyone without an admin login", async () => {
      admin = { headers: {} }
      expect((await list()).status).toBe(401)
    })

    /** Medusa's roles are a licensed feature, so its module is not there. */
    const pretendRoles = () => {
      const isInstalled = MedusaModule.isInstalled.bind(MedusaModule)
      jest
        .spyOn(MedusaModule, "isInstalled")
        .mockImplementation(
          (...args) => args[0] === Modules.RBAC || isInstalled(...args)
        )
    }

    // `product-permissions.unit.spec.ts` checks which permission is asked for.
    it("refuses a role without the permission to read products", async () => {
      await addProduct("Shirt")
      pretendRoles()
      getContainer().register(
        Modules.RBAC,
        // For every user, no role.
        asValue({ retrieveActorAuthzContextConfig: async () => undefined })
      )

      const { status, data } = await list()

      expect({ status, type: data.type }).toEqual({
        status: 403,
        type: "forbidden",
      })
      expect(data).not.toHaveProperty("products")
    })

    it("has no channels for a role that may not read them", async () => {
      const { result: channels } = await createSalesChannelsWorkflow(
        getContainer()
      ).run({ input: { salesChannelsData: [{ name: "Web" }] } })
      const shirt = await addProduct("Shirt")
      await addProduct("Towel")
      await linkProductsToSalesChannelWorkflow(getContainer()).run({
        input: { id: channels[0].id, add: [shirt] },
      })
      /** What the route answers after Medusa's check of the role's permissions. */
      const channelsFor = async (permissions?: string[]) => {
        let answer: Row = {}
        await GET(
          {
            scope: getContainer(),
            validatedQuery: { order: "title", offset: 0, limit: 20 },
            rbac_context: permissions && { permissions },
          } as any,
          { json: (body: Row) => (answer = body) } as any
        )
        return answer.products.map((product: Row) => [
          product.title,
          product.sales_channel_ids,
        ])
      }
      const all = [
        ["Shirt", [channels[0].id]],
        ["Towel", []],
      ]
      // A store without roles.
      expect(await channelsFor()).toEqual(all)

      pretendRoles()
      for (const permission of ["sales_channel:read", "sales_channel:*"]) {
        expect(await channelsFor(["product:read", permission])).toEqual(all)
      }
      // Not `[]`, which is a product in no channel.
      for (const more of [[], ["sales_channel:update"]]) {
        expect(await channelsFor(["product:read", ...more])).toEqual([
          ["Shirt", null],
          ["Towel", null],
        ])
      }
    })

    it("answers within a second with 20,000 products", async () => {
      // Half of them have a description, a third of these in each status.
      await dbConnection.raw(
        `insert into product (id, title, handle, description, created_at)
         select 'prod_' || n, 'Product ' || n, 'many-' || n,
           'A light summer shirt, woven in Riga from washed flax.',
           now() - n * interval '1 minute'
         from generate_series(1, 20000) n`
      )
      await dbConnection.raw(
        `insert into product_variant (id, title, sku, product_id)
         select 'variant_' || n || '_' || size, size, 'SKU-' || n || size,
           'prod_' || n
         from generate_series(1, 20000) n, unnest(array['S', 'M', 'L']) size`
      )
      await dbConnection.raw(
        `insert into storefront_studio_entry (id, type, record_id, published_at)
         select 'sfentry_' || n, 'product', 'prod_' || n,
           case when n % 3 > 0 then now() end
         from generate_series(1, 10000) n`
      )
      await dbConnection.raw(
        `insert into storefront_studio_entry_version
           (id, entry_id, number, status, revision, title, slug, entry_ids, block_ids, content)
         select 'sfver_' || n || '_' || number, 'sfentry_' || n,
           nullif(number, 0),
           case when number = 0 then 'draft' else 'published' end,
           -- The draft of every third one was saved after its last publish.
           case when number = 0 then 3 + (n % 3 = 2)::int else number end,
           '', '', '{}', '{}', ?::jsonb
         from generate_series(1, 10000) n, generate_series(0, 3) number
         where number = 0 or n % 3 > 0`,
        [
          JSON.stringify({
            title: "",
            slug: "",
            fields: { description: rich("Soft linen. ".repeat(50)) },
            blocks: [],
          }),
        ]
      )
      // As PostgreSQL does by itself in a store that runs.
      await dbConnection.raw("analyze")

      const counts = {
        none: 10_000,
        draft: 3_333,
        published: 3_334,
        changed: 3_333,
      }
      const statuses = Object.keys(counts)
      const slow: object[] = []
      for (const status of [
        undefined,
        ...statuses.map((status) => [status]),
        ["draft", "none"],
        ["published", "changed"],
        ["draft", "published", "changed"],
        statuses,
      ]) {
        const wanted = status ?? statuses
        const count = wanted.reduce((sum, status) => sum + counts[status], 0)
        for (const more of [
          { order: "title" },
          { order: "-created_at", offset: count - 20 },
          { q: "summer sku" },
        ]) {
          const params = { status, ...more }
          // The fastest of three, because other tests run at the same time.
          let fastest = Infinity
          for (let tries = 0; tries < 3; tries++) {
            const start = performance.now()
            const data = await found(params)
            fastest = Math.min(fastest, performance.now() - start)
            expect([params, data.count, data.products.length]).toEqual([
              params,
              count,
              20,
            ])
            for (const { entry } of data.products) {
              expect(wanted).toContain(entry?.status ?? "none")
            }
          }
          if (fastest > 1000) {
            slow.push({ params, milliseconds: Math.round(fastest) })
          }
        }
      }
      expect(slow).toEqual([])
    })
  },
})
