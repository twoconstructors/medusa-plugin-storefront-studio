import type { MedusaStoreRequest } from "@medusajs/framework/http"
import { withBlocks } from "../../store/content/entries/store-entry"

const DE = "de-DE"

describe("the title in a language", () => {
  const titleOf = async (type: string, title: string) => {
    const entry = {
      id: "sfentry_1",
      type,
      product_id: null,
    collection_id: null,
    category_id: null,
      title,
      slug: "",
      published_at: "2026-12-28T00:00:00.000Z",
      is_homepage: false,
      locale: DE,
      rows: {},
    }
    // Nothing is looked up, because the entry has no images.
    const scope = {} as MedusaStoreRequest["scope"]
    const languages = { locale: DE, original: null, others: [DE] }
    const texts = new Map([["sfentry_1", { title: "Hemd" }]])
    return (await withBlocks(scope, entry, languages, texts, [])).title
  }

  it("is Medusa's translation", async () => {
    expect(await titleOf("page", "Shirt")).toBe("Hemd")
  })

  it("stays empty for a product, whose title is not the entry's", async () => {
    expect(await titleOf("product", "")).toBe("")
  })
})
