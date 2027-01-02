/** What the section on Medusa's page of a collection or a category asks for. */
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { DE, helpersOf, type Config, type Row } from "./helpers"

jest.setTimeout(120 * 1000)

medusaIntegrationTestRunner({
  testSuite: (suite) => {
    const { api } = suite
    const { products, setStoreLocales, signIn } = helpersOf(suite)

    let admin: Config
    let userId: string
    const get = async (path: string, config: object = admin): Promise<Row> =>
      await api
        .get(`/admin/content/${path}`, config)
        .catch(({ response }: Row) => response)
    const post = async (path: string, body: object): Promise<Row> =>
      (await api.post(`/admin/content/entries${path}`, body, admin)).data.entry

    beforeEach(async () => {
      const ada = await signIn("Ada", "Admin")
      admin = ada
      userId = ada.userId
      await setStoreLocales(DE)
    })

    const text = JSON.stringify({
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Light linen" }] },
      ],
    })
    /** Begins the content of a record, saves it, and gives back what a list tells. */
    const write = async (type: string, id: string) => {
      const entry = await post("", { type, [`${type}_id`]: id })
      await post(`/${entry.id}`, {
        revision: 1,
        fields: { description: text },
        blocks: [{ type: "hero", fields: { heading: "New in" } }],
      })
      return {
        id: entry.id,
        type,
        [`${type}_id`]: id,
        status: "draft",
        live: null,
        draft: {
          revision: 2,
          saved_by: { id: userId, name: "Ada Admin" },
          fields: { description: text },
          block_types: ["hero"],
        },
        translation_status: [
          { locale: DE, is_enabled: true, total: 2, missing: 2, outdated: 0 },
        ],
      }
    }

    it("tells of a collection and its content", async () => {
      const { id } = await products().createProductCollections({
        title: "Summer",
        handle: "summer",
      })
      const path = `collections/${id}`

      expect(await get(path)).toMatchObject({ status: 200 })
      expect((await get(path)).data).toEqual({
        collection: { id, title: "Summer", handle: "summer", entry: null },
      })

      const entry = await write("collection", id)
      expect((await get(path)).data.collection.entry).toMatchObject(entry)
    })

    it("tells of a category, its content, and whether visitors see it", async () => {
      const make = async (name: string, more: object = {}) =>
        (
          await products().createProductCategories({
            name,
            handle: name.toLowerCase(),
            is_active: true,
            ...more,
          })
        ).id
      const id = await make("Shirts", { description: "For warm days" })
      const path = `categories/${id}`

      expect((await get(path)).data).toEqual({
        category: {
          id,
          name: "Shirts",
          handle: "shirts",
          description: "For warm days",
          status: "available",
          entry: null,
        },
      })
      const entry = await write("category", id)
      expect((await get(path)).data.category.entry).toMatchObject(entry)

      const hidden = await make("Hidden", { is_active: false })
      const below = await make("Below", { parent_category_id: hidden })
      const internal = await make("Internal", { is_internal: true })
      const statusOf = async (id: string) =>
        (await get(`categories/${id}`)).data.category.status
      expect(await statusOf(hidden)).toBe("inactive")
      expect(await statusOf(below)).toBe("inactive_above")
      expect(await statusOf(internal)).toBe("inactive")
    })

    it("answers 404 for one that is gone, and nobody without a login", async () => {
      const collection = await products().createProductCollections({
        title: "Gone",
      })
      await products().softDeleteProductCollections([collection.id])
      const category = await products().createProductCategories({ name: "Gone" })
      await products().softDeleteProductCategories([category.id])

      for (const path of [
        `collections/${collection.id}`,
        `categories/${category.id}`,
        "collections/pcol_nothing",
        "categories/pcat_nothing",
      ]) {
        expect({ path, status: (await get(path)).status }).toEqual({
          path,
          status: 404,
        })
        expect((await get(path, {})).status).toBe(401)
      }
    })
  },
})
