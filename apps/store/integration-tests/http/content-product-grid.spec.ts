/** The Product grid: a block that names products and a collection of Medusa. */
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/framework/utils"
import {
  createApiKeysWorkflow,
  createSalesChannelsWorkflow,
  createUserAccountWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
} from "@medusajs/medusa/core-flows"

jest.setTimeout(120 * 1000)

const ENTRIES = "/admin/content/entries"
const DE = "de-DE"

medusaIntegrationTestRunner({
  testSuite: ({ api, dbConnection, getContainer }) => {
    type Row = Record<string, any>
    type Config = { headers: Record<string, string> }
    let admin: Config
    let storefront: Config
    /** Two that are published, and a draft. In no sales channel. */
    let shirt: string
    let cap: string
    let secret: string
    let summer: string

    const products = () => getContainer().resolve(Modules.PRODUCT)

    const post = async (path: string, body: object = {}): Promise<any> =>
      await api
        .post(`${ENTRIES}${path}`, body, admin)
        .catch(({ response }) => response)
    /** The answer to a change that has to succeed. */
    const change = async (path: string, body: object = {}): Promise<Row> => {
      const { status, data } = await post(path, body)
      expect({ path, status, errors: data.errors }).toEqual({
        path,
        status: 200,
      })
      return data
    }

    const SHOP = { title: "Shop", slug: "shop" }
    const create = async (...blocks: object[]) =>
      await change("", { type: "page", ...SHOP, blocks })
    const save = async (id: string, revision: number, ...blocks: object[]) =>
      await change(`/${id}`, { revision, ...SHOP, blocks })
    const publish = async (id: string, revision = 1) =>
      await change(`/${id}/publish`, { revision })
    /** The path and the code of each error or warning. */
    const listed = (problems: Row[]) =>
      problems.map(({ path, code }) => `${path} ${code}`)
    const problems = ({ status, data }: Row): string[] => {
      expect({ status, code: data.code }).toEqual({
        status: 400,
        code: "invalid_content",
      })
      return listed(data.errors)
    }

    const grid = (fields: object, more: object = {}) => ({
      type: "product_grid",
      fields,
      ...more,
    })
    /** The same block with other values. */
    const withFields = (block: Row, fields: object) => ({
      ...block,
      fields: { ...block.fields, ...fields },
    })
    /** The blocks of the page as a storefront gets them. */
    const visit = async (query = ""): Promise<Row[]> =>
      (await api.get(`/store/content/entries/page/shop${query}`, storefront))
        .data.entry.blocks
    const rows = async (): Promise<Row[]> =>
      (
        await dbConnection.raw(
          `select *, array(
             select p.product_id from storefront_studio_product_in_entry p
             where p.reference_id = g.id order by p.rank
           ) as products from storefront_studio_product_grid g order by rank`
        )
      ).rows
    const remove = async (path: string) => {
      const { status } = await api.delete(`/admin/${path}`, admin)
      expect(status).toBe(200)
    }

    beforeEach(async () => {
      const container = getContainer()
      const { result: channels } = await createSalesChannelsWorkflow(
        container
      ).run({ input: { salesChannelsData: [{ name: "Webshop" }] } })
      const { result: keys } = await createApiKeysWorkflow(container).run({
        input: {
          api_keys: [{ title: "Key", type: "publishable", created_by: "" }],
        },
      })
      await linkSalesChannelsToApiKeyWorkflow(container).run({
        input: { id: keys[0].id, add: [channels[0].id] },
      })
      storefront = { headers: { "x-publishable-api-key": keys[0].token } }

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
      await stores.updateStores(id, {
        supported_locales: [{ locale_code: DE }],
      })

      const made = await products().createProducts([
        { title: "Shirt", status: "published" },
        { title: "Cap", status: "published" },
        { title: "Secret", status: "draft" },
      ])
      ;[shirt, cap, secret] = ["Shirt", "Cap", "Secret"].map(
        (title) => made.find((product) => product.title === title)!.id
      )
      summer = (await products().createProductCollections({ title: "Summer" }))
        .id
    })

    describe("the two sources", () => {
      it("a new block has chosen products, none yet, and a limit of 8", async () => {
        const { entry, warnings } = await create({ type: "product_grid" })
        expect(warnings).toEqual([])
        expect(entry.draft.blocks).toEqual([
          {
            id: expect.stringMatching(/^sfproductgrid_/),
            type: "product_grid",
            locales: null,
            fields: {
              heading: "",
              source: "products",
              products: [],
              collection: "",
              limit: 8,
            },
            translations: {},
          },
        ])
      })

      it("chosen products are published in their order, all of them", async () => {
        const { entry } = await create(
          grid(
            { heading: "New", products: [cap, shirt], limit: 1 },
            {
              translations: { [DE]: { heading: { value: "Neu" } } },
            }
          )
        )
        const [{ id }] = entry.draft.blocks
        await publish(entry.id)

        const fields = {
          heading: "New",
          source: "products",
          products: [{ id: cap }, { id: shirt }],
          collection: null,
          limit: 1,
        }
        expect(await visit()).toEqual([{ id, type: "product_grid", fields }])
        expect(await visit(`?locale=${DE}`)).toEqual([
          { id, type: "product_grid", fields: { ...fields, heading: "Neu" } },
        ])
        expect(await rows()).toMatchObject([
          { id, entry_id: entry.id, rank: 0, products: [cap, shirt], limit: 1 },
        ])
      })

      it("a switch keeps what was chosen, and shows only what counts", async () => {
        const both = { products: [shirt, cap], collection: summer }
        const { entry } = await create(grid(both))
        const [block] = entry.draft.blocks
        await publish(entry.id)
        expect((await visit())[0].fields).toMatchObject({
          source: "products",
          products: [{ id: shirt }, { id: cap }],
          collection: null,
        })

        const { entry: saved } = await save(
          entry.id,
          1,
          withFields(block, { source: "collection" })
        )
        expect(saved.draft.blocks[0].fields).toMatchObject({
          ...both,
          source: "collection",
        })
        await publish(entry.id, 2)
        expect((await visit())[0].fields).toMatchObject({
          source: "collection",
          products: [],
          collection: { id: summer },
        })
        // Only what visitors see has rows.
        expect(await rows()).toMatchObject([
          { source: "collection", collection: summer, products: [] },
        ])

        // And back again.
        await save(entry.id, 2, block)
        await publish(entry.id, 3)
        expect((await visit())[0].fields).toMatchObject({
          products: [{ id: shirt }, { id: cap }],
          collection: null,
        })
      })

      it("the preview has the draft's choice", async () => {
        const { entry } = await create(grid({ products: [shirt] }))
        await publish(entry.id)
        const [block] = entry.draft.blocks
        await save(entry.id, 1, withFields(block, { products: [cap, secret] }))
        const { data } = await api.post(
          `${ENTRIES}/${entry.id}/preview-token`,
          undefined,
          admin
        )
        const preview = await api.get(`/store/content/preview/${entry.id}`, {
          headers: {
            ...storefront.headers,
            "x-storefront-studio-preview-token": data.token,
          },
        })
        expect(preview.data.entry.blocks[0].fields.products).toEqual([
          { id: cap },
          { id: secret },
        ])
        expect((await visit())[0].fields.products).toEqual([{ id: shirt }])
      })
    })

    describe("a save refuses", () => {
      const refusal = async (fields: object, more?: object) =>
        problems(await post("", { type: "page", blocks: [grid(fields, more)] }))

      it.each([0, -1, 101, 2.5, "8", ""])("a limit of %p", async (limit) => {
        expect(await refusal({ limit })).toEqual([
          "blocks.0.fields.limit invalid_number",
        ])
      })

      it("a product twice, and more than 100", async () => {
        expect(await refusal({ products: [shirt, cap, shirt] })).toEqual([
          "blocks.0.fields.products duplicate_id",
        ])
        const many = Array.from({ length: 101 }, (_, n) => `prod_${n}`)
        expect(await refusal({ products: many })).toEqual([
          "blocks.0.fields.products too_many_items",
        ])
        const { entry } = await create(grid({ products: many.slice(1) }))
        expect(entry.draft.blocks[0].fields.products).toHaveLength(100)
      })

      it("an id that no product or collection can have", async () => {
        const long = "p".repeat(101)
        expect(
          await refusal({ products: [shirt, long], collection: long })
        ).toEqual([
          "blocks.0.fields.products invalid_id",
          "blocks.0.fields.collection invalid_id",
        ])
      })

      it("a translation of anything but the heading", async () => {
        const value = { value: "x" }
        const texts = {
          source: value,
          products: value,
          collection: value,
          limit: value,
        }
        expect(
          (await refusal({}, { translations: { [DE]: texts } })).sort()
        ).toEqual(
          Object.keys(texts)
            .map((name) => `blocks.0.translations.${DE}.${name} not_translatable`)
            .sort()
        )
      })
    })

    it("a limit that is missing is 8, and 1 and 100 are allowed", async () => {
      const { entry } = await create(
        grid({ products: [shirt] }),
        grid({ products: [shirt], limit: null }),
        grid({ products: [shirt], limit: 1 }),
        grid({ products: [shirt], limit: 100 })
      )
      await publish(entry.id)
      expect((await visit()).map(({ fields }) => fields.limit)).toEqual([
        8, 8, 1, 100,
      ])
    })

    it("a publish refuses an empty choice, but only where it counts", async () => {
      const { entry, warnings } = await create(
        grid({ collection: summer }),
        grid({ source: "collection", products: [shirt] }),
        grid({ products: [shirt] }),
        grid({ source: "collection", collection: summer })
      )
      expect(warnings).toEqual([])
      const [first, second] = entry.draft.blocks
      expect(
        problems(await post(`/${entry.id}/publish`, { revision: 1 }))
      ).toEqual([
        `blocks.${first.id}.fields.products required`,
        `blocks.${second.id}.fields.collection required`,
      ])
      expect(await rows()).toEqual([])
    })

    describe("products and collections that are not in Medusa", () => {
      it("are warned about by a save, and refused by a publish", async () => {
        await remove(`products/${cap}`)
        await remove(`collections/${summer}`)
        const { entry, warnings } = await create(
          grid({ products: [shirt, cap, "prod_no"], collection: summer }),
          grid({ source: "collection", products: [cap], collection: summer })
        )
        const [first, second] = entry.draft.blocks
        // It is kept, for whoever has to take it out.
        expect(first.fields.products).toEqual([shirt, cap, "prod_no"])
        const expected = [
          `blocks.${first.id}.fields.products unknown_product`,
          `blocks.${first.id}.fields.products unknown_product`,
          `blocks.${second.id}.fields.collection unknown_collection`,
        ]
        expect(listed(warnings)).toEqual(expected)
        // One for each, which says which.
        expect(warnings.map(({ message }: Row) => message)).toEqual([
          expect.stringContaining(cap),
          expect.stringContaining("prod_no"),
          expect.stringContaining(summer),
        ])
        expect(
          problems(await post(`/${entry.id}/publish`, { revision: 1 }))
        ).toEqual(expected)
        expect(await rows()).toEqual([])
      })

      it("are listed up to 1000, and are refused by a publish all the same", async () => {
        const missing = Array.from({ length: 100 }, (_, n) => `prod_no_${n}`)
        const { entry, warnings } = await create(
          grid({ products: [shirt] }),
          ...Array(11).fill(grid({ products: missing }))
        )
        expect(warnings).toHaveLength(1000)
        const [, first] = entry.draft.blocks
        expect(listed(warnings.slice(0, 100))).toEqual(
          Array(100).fill(`blocks.${first.id}.fields.products unknown_product`)
        )
        expect(
          problems(await post(`/${entry.id}/publish`, { revision: 1 }))
        ).toEqual(listed(warnings))
        expect(await rows()).toEqual([])
      })

      it("do not matter where the source does not name them", async () => {
        await remove(`products/${cap}`)
        const { entry, warnings } = await create(
          grid({ products: [shirt], collection: "pcol_no" }),
          grid({ source: "collection", products: [cap], collection: summer })
        )
        expect(warnings).toEqual([])
        await publish(entry.id)
        expect(await visit()).toHaveLength(2)
      })

      it("do not break a page that is live", async () => {
        const { entry } = await create(
          grid({ products: [shirt, cap] }),
          grid({ source: "collection", collection: summer })
        )
        await publish(entry.id)
        const before = await visit()
        expect(before[0].fields.products).toEqual([{ id: shirt }, { id: cap }])
        await remove(`products/${cap}`)
        await remove(`collections/${summer}`)
        // The product goes from the grid a moment later.
        for (let tries = 0; tries < 200; tries++) {
          if ((await rows())[0].products.length === 1) {
            break
          }
          await new Promise((resolve) => setTimeout(resolve, 25))
        }
        const [first, second] = before
        expect(await visit()).toEqual([
          withFields(first, { products: [{ id: shirt }] }),
          second,
        ])
      })
    })

    it("a product that is a draft, or in no sales channel, is allowed", async () => {
      const { entry, warnings } = await create(grid({ products: [secret] }))
      expect(warnings).toEqual([])
      await publish(entry.id)
      expect((await visit())[0].fields.products).toEqual([{ id: secret }])
    })

    it("a delete of the page leaves no row", async () => {
      const { entry } = await create(grid({ products: [shirt] }))
      await publish(entry.id)
      expect(await rows()).toHaveLength(1)
      await remove(`content/entries/${entry.id}`)
      expect(await rows()).toEqual([])
    })
  },
})
