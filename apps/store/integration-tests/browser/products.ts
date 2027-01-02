/** What the tests of a Product grid and of product descriptions share. */
import type { Page } from "@playwright/test"
import { button, editor } from "./editor"
import { signIn, test as base } from "./test"

type NewProduct = {
  title: string
  handle?: string
  description?: string
  status?: string
  collection_id?: string
  thumbnail?: string
  /** Visitors see a product only in its channels, and it has none by itself. */
  sales_channels?: { id: string }[]
  variants?: object[]
}

/** With products and collections of the test's own, which are gone after it. */
export const test = base.extend<{
  /** Makes products in Medusa, and gives back their ids. */
  makeProducts: <Products extends (string | NewProduct)[]>(
    ...products: Products
  ) => Promise<{ [Place in keyof Products]: string }>
  makeCollection: (title: string) => Promise<string>
  /** Deletes what is at the path of an admin route. */
  remove: (path: string) => Promise<void>
}>({
  makeProducts: async ({ post }, use) => {
    const made: string[] = []
    await use(async (...products) => {
      const { created } = await post("/admin/products/batch", {
        create: products.map((product) => ({
          status: "published",
          options: [{ title: "Size", values: ["M"] }],
          ...(typeof product === "string" ? { title: product } : product),
        })),
      })
      const idOf = (title: string): string =>
        created.find((product: NewProduct) => product.title === title).id
      const ids = products.map((product) =>
        idOf(typeof product === "string" ? product : product.title)
      )
      made.push(...ids)
      return ids as { [Place in keyof typeof products]: string }
    })
    if (made.length > 0) {
      await post("/admin/products/batch", { delete: made })
    }
  },
  makeCollection: async ({ post, remove }, use) => {
    const made: string[] = []
    await use(async (title) => {
      const { collection } = await post("/admin/collections", { title })
      made.push(collection.id)
      return collection.id
    })
    for (const id of made) {
      await remove(`/admin/collections/${id}`)
    }
  },
  remove: async ({ request }, use) => {
    const headers = await signIn(request)
    await use(async (path) => {
      await request.delete(path, { headers })
    })
  },
})

/** The drawer with Medusa's products. */
export const productPicker = (page: Page) =>
  page.getByRole("dialog", { name: "Choose products" })
export const pickerAction = (page: Page, name: string) =>
  productPicker(page).getByRole("button", { name, exact: true })
/** What a product is ticked with. */
export const productTick = (page: Page, title: string) =>
  productPicker(page).getByRole("checkbox", { name: title, exact: true })
export const productSearch = (page: Page) =>
  productPicker(page).getByRole("searchbox", { name: "Search" })

/** The chosen products in the form, in their order. */
export const chosenProducts = (page: Page) =>
  editor(page).getByRole("list", { name: "Chosen products" }).getByRole("button")
export const chosenProduct = (page: Page, title: string) =>
  button(page, `${title} actions`)
/** Opens the drawer, when some are chosen already and when none is. */
export const editProducts = (page: Page) => button(page, "Edit: Chosen products")
export const chooseProducts = (page: Page) => button(page, "Choose products")

/** One of the two cards. */
export const source = (page: Page, name: "Chosen products" | "A collection") =>
  editor(page).getByRole("radio", { name })
/** The collection, by what the field says now. */
export const collectionField = (page: Page, name: string) =>
  button(page, `Collection: ${name}`)
/** The list of collections that the field opens. */
export const collections = (page: Page) =>
  page.getByRole("dialog", { name: "Collection", exact: true })
export const collectionOption = (page: Page, title: string) =>
  collections(page).getByRole("button", { name: title, exact: true })
