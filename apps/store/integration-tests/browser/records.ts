/** What the tests share of collections, categories and their content. */
import { ENTRIES } from "./editor"
import { test as base } from "./products"

export type Kind = "collection" | "category"
export const KINDS = {
  collection: {
    path: "/collections/summer",
    reference: "product_collection",
    name: "title",
    /** Medusa has a plain description of a category only. */
    plain: "",
    plainInGerman: "",
  },
  category: {
    path: "/categories/summer",
    reference: "product_category",
    name: "name",
    plain: "For warm days",
    plainInGerman: "Für warme Tage",
  },
}

export const test = base.extend<{
  /** One called "Summer", with a towel in it that visitors can see. */
  makeSummer: (kind: Kind, more?: object) => Promise<string>
  /** Creates its content, saves it, and gives back the entry's id. */
  write: (kind: Kind, recordId: string, draft: object) => Promise<string>
}>({
  makeSummer: async ({ get, post, makeProducts, remove }, use) => {
    const made: string[] = []
    await use(async (kind, more) => {
      let id: string
      if (kind === "collection") {
        const { collection } = await post("/admin/collections", {
          title: "Summer",
          handle: "summer",
        })
        id = collection.id
        made.push(`/admin/collections/${id}`)
      } else {
        const { product_category } = await post("/admin/product-categories", {
          name: "Summer",
          handle: "summer",
          description: KINDS.category.plain,
          is_active: true,
          ...more,
        })
        id = product_category.id
        made.push(`/admin/product-categories/${id}`)
      }
      const { sales_channels } = await get("/admin/sales-channels")
      const product = {
        sales_channels: [{ id: sales_channels[0].id }],
        variants: [
          {
            title: "M",
            options: { Size: "M" },
            prices: [{ amount: 25, currency_code: "eur" }],
          },
        ],
      }
      await makeProducts(
        {
          ...product,
          title: "Towel",
          handle: "towel",
          ...(kind === "collection"
            ? { collection_id: id }
            : { categories: [{ id }] }),
        },
        { ...product, title: "Scarf", handle: "scarf" }
      )
      return id
    })
    for (const path of made) {
      await remove(path)
    }
  },
  write: async ({ post }, use) => {
    await use(async (type, recordId, draft) => {
      const { entry } = await post(ENTRIES, {
        type,
        [`${type}_id`]: recordId,
      })
      await post(`${ENTRIES}/${entry.id}`, { revision: 1, ...draft })
      return entry.id
    })
  },
})
