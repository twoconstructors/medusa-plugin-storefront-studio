/** What the tests of a product's description share, in its editor and beside it. */
import type { Page } from "@playwright/test"
import { editor, ENTRIES, richText } from "./editor"
import { test as base } from "./products"

type Described = { id: string; productId: string }

export const test = base.extend<{
  /** A product in the store's only channel. */
  makeShirt: (more?: object) => Promise<string>
  /** The same with a description, which has this content. */
  describe: (content?: object, product?: object) => Promise<Described>
  publish: (id: string) => Promise<void>
}>({
  makeShirt: async ({ get, makeProducts }, use) => {
    await use(async (more) => {
      const { sales_channels } = await get("/admin/sales-channels")
      const main = sales_channels.find(
        ({ name }: { name: string }) => name === "Default Sales Channel"
      )
      const [id] = await makeProducts({
        title: "Linen shirt",
        handle: "linen-shirt",
        description: "Plain linen",
        sales_channels: [{ id: main.id }],
        ...more,
      })
      return id
    })
  },
  describe: async ({ post, makeShirt }, use) => {
    await use(async (content = {}, product) => {
      const productId = await makeShirt(product)
      const { entry } = await post(ENTRIES, {
        type: "product",
        product_id: productId,
      })
      await post(`${ENTRIES}/${entry.id}`, {
        revision: entry.draft.revision,
        ...content,
      })
      return { id: entry.id, productId }
    })
  },
  publish: async ({ get, post }, use) => {
    await use(async (id) => {
      const { revision } = (await get(`${ENTRIES}/${id}`)).entry.draft
      await post(`${ENTRIES}/${id}/publish`, { revision })
    })
  },
})

export const describedAs = (text: string, more: object = {}) => ({
  fields: { description: richText(text) },
  ...more,
})

/** The rich text in the editor. */
export const description = (page: Page) =>
  editor(page).getByRole("textbox", { name: "Description", exact: true })

/** Our section on Medusa's own page of a product. */
export const section = (page: Page) =>
  page.getByRole("region", { name: "Storefront description", exact: true })
export const writeButton = (page: Page) =>
  section(page).getByRole("button", { name: "Write description" })
export const editLink = (page: Page) =>
  section(page).getByRole("link", { name: "Edit storefront description" })
