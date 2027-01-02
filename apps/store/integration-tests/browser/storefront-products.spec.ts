/** The product page of the example storefront, and the preview of one. */
import type { Page } from "@playwright/test"
import { ENTRIES } from "./editor"
import { hero, paragraph, previewAddress } from "./preview"
import { test as base } from "./products"
import { expect, setLocales } from "./test"

const DE = "de-DE"
/** The language of the originals, which is the store's `defaultLocale`. */
const EN = "en-US"
const PHOTO = "https://images.example.com/towel.png"

type Draft = { fields?: object; blocks?: object[]; translations?: object }

const test = base.extend<{
  /** The address of a product's page. */
  addressOf: (handle: string, language?: string) => string
  /** A product of the test's own that visitors can see, unless it is a draft. */
  makeTowel: (status?: string) => Promise<string>
  /** Creates a product's description, saves it, and gives back its entry's id. */
  describe: (productId: string, draft: Draft) => Promise<string>
  previewOf: (id: string, locale?: string) => Promise<string>
  /** Chooses the store's languages, which the test's end takes out again. */
  setLanguages: (...codes: string[]) => Promise<void>
  /** Translates a product in Medusa. */
  translate: (id: string, locale: string, texts: object) => Promise<void>
}>({
  addressOf: async ({}, use) => {
    await use(
      (handle, language) =>
        `${process.env.BROWSER_TEST_STOREFRONT_URL}${language ? `/${language}` : ""}/products/${handle}`
    )
  },
  makeTowel: async ({ get, makeProducts }, use) => {
    await use(async (status = "published") => {
      const { sales_channels } = await get("/admin/sales-channels")
      const [id] = await makeProducts({
        title: "Towel",
        handle: "towel",
        description: "A plain towel",
        status,
        thumbnail: PHOTO,
        sales_channels: [{ id: sales_channels[0].id }],
        variants: [
          {
            title: "M",
            options: { Size: "M" },
            prices: [{ amount: 25, currency_code: "eur" }],
          },
        ],
      })
      return id
    })
  },
  describe: async ({ post }, use) => {
    await use(async (product_id, draft) => {
      const { entry } = await post(ENTRIES, { type: "product", product_id })
      await post(`${ENTRIES}/${entry.id}`, { revision: 1, ...draft })
      return entry.id
    })
  },
  previewOf: async ({ post }, use) => {
    await use(async (id, locale) => {
      const { token } = await post(`${ENTRIES}/${id}/preview-token`, {})
      return previewAddress({
        type: "product",
        id,
        token,
        ...(locale && { locale }),
      })
    })
  },
  setLanguages: async ({ get, post }, use) => {
    await use((...codes) => setLocales(get, post, ...codes))
    await setLocales(get, post)
  },
  translate: async ({ post }, use) => {
    await use(async (reference_id, locale_code, translations) => {
      await post("/admin/translations/batch", {
        create: [
          { reference: "product", reference_id, locale_code, translations },
        ],
      })
    })
  },
})

const rich = (...content: object[]) => JSON.stringify({ type: "doc", content })
const heading = (text: string) => ({
  type: "heading",
  attrs: { level: 2 },
  content: [{ type: "text", text }],
})

const gridOf = (...products: string[]) => ({
  type: "product_grid",
  fields: { products },
})
/** A description in English and in German. */
const inBoth = (blocks: object[]): Draft => ({
  fields: { description: rich(paragraph("Soft linen")) },
  blocks,
  translations: {
    [DE]: {
      fields: { description: { value: rich(paragraph("Weiches Leinen")) } },
    },
  },
})

const headings = (page: Page) => page.getByRole("heading")
const photo = (page: Page, name: string) => page.getByRole("img", { name })

test("a product page shows the rich description, or else Medusa's", async ({
  page,
  addressOf,
  makeTowel,
  describe,
  post,
}) => {
  const id = await makeTowel()
  const address = addressOf("towel")

  expect((await page.goto(address))?.status()).toBe(200)
  await expect(page).toHaveTitle("Towel")
  await expect(headings(page)).toHaveText(["Towel"])
  await expect(page.getByText("€25.00")).toBeVisible()
  await expect(photo(page, "Towel")).toHaveAttribute("src", PHOTO)
  await expect(page.getByText("A plain towel")).toBeVisible()

  const entry = await describe(id, {
    fields: { description: rich(heading("Woven"), paragraph("Soft linen")) },
    blocks: [hero("Care", { text: "Wash it cold" })],
  })
  await page.reload()
  await expect(page.getByText("A plain towel")).toBeVisible()
  await expect(page.getByText("Soft linen")).toHaveCount(0)

  await post(`${ENTRIES}/${entry}/publish`, { revision: 2 })
  await page.reload()
  await expect(headings(page)).toHaveText(["Towel", "Woven", "Care"])
  await expect(page.getByText("Soft linen")).toBeVisible()
  await expect(page.getByText("Wash it cold")).toBeVisible()
  await expect(page.getByText("€25.00")).toBeVisible()
  await expect(page.getByText("A plain towel")).toHaveCount(0)
})

test("a product in a grid leads to its page", async ({
  page,
  addressOf,
  makeTowel,
  post,
}) => {
  const id = await makeTowel()
  const { entry } = await post(ENTRIES, {
    type: "page",
    title: "Shop",
    slug: "shop",
    blocks: [gridOf(id)],
  })
  await post(`${ENTRIES}/${entry.id}/publish`, { revision: 1 })

  await page.goto(`${process.env.BROWSER_TEST_STOREFRONT_URL}/shop`)
  await page.getByRole("link", { name: "Towel" }).click()

  await expect(page).toHaveURL(addressOf("towel"))
  await expect(headings(page)).toHaveText(["Towel"])
})

test("a grid can have more products than fit in a short address", async ({
  page,
  get,
  post,
  makeProducts,
}) => {
  const { sales_channels } = await get("/admin/sales-channels")
  const names = Array.from({ length: 30 }, (_, n) => `Towel ${n + 1}`)
  const ids = await makeProducts(
    ...names.map((title) => ({
      title,
      sales_channels: [{ id: sales_channels[0].id }],
    }))
  )
  const { entry } = await post(ENTRIES, {
    type: "page",
    title: "Shop",
    slug: "shop",
    blocks: [{ type: "product_grid", fields: { products: ids, limit: 30 } }],
  })
  await post(`${ENTRIES}/${entry.id}/publish`, { revision: 1 })

  await page.goto(`${process.env.BROWSER_TEST_STOREFRONT_URL}/shop`)
  await expect(page.getByRole("listitem")).toHaveText(names)
})

test("a product page is all in one language", async ({
  page,
  addressOf,
  makeTowel,
  describe,
  setLanguages,
  translate,
  post,
}) => {
  await setLanguages(DE, EN)
  const id = await makeTowel()
  await translate(id, DE, {
    title: "Handtuch",
    description: "Ein einfaches Handtuch",
  })
  await translate(id, EN, { title: "Bath towel", description: "From the US" })
  const expectIn = async (language: string, title: string, text: string) => {
    await page.goto(addressOf("towel", language))
    await expect(page).toHaveTitle(title)
    await expect(page.getByRole("main"), language).toHaveText(text)
  }
  const expectNone = async (language: string) =>
    expect((await page.goto(addressOf("towel", language)))?.status()).toBe(404)

  // Only with Medusa's own texts.
  const plain = "Towel€25.00A plain towel"
  await expectIn("", "Towel", plain)
  await expectIn("de", "Handtuch", "Handtuch€25.00Ein einfaches Handtuch")
  await expectNone("fr")
  await expectNone(DE)
  // Medusa itself goes on serving a language that was removed.
  await setLanguages(EN)
  await expectNone("de")

  await setLanguages(DE, EN)
  const entry = await describe(id, inBoth([gridOf(id)]))
  await post(`${ENTRIES}/${entry}/publish`, { revision: 2 })
  const original = "Towel€25.00Soft linenTowel€25.00"
  await expectIn("", "Towel", original)
  await expectIn(
    "de",
    "Handtuch",
    "Handtuch€25.00Weiches LeinenHandtuch€25.00"
  )
  await expect(page.getByRole("link", { name: "Handtuch" })).toHaveAttribute(
    "href",
    "/de/products/towel"
  )
  // The plugin has only the original in the language of the originals.
  await expectIn("en", "Towel", original)
  await setLanguages(EN)
  await expectNone("de")
})

test("a product that visitors cannot see is not found", async ({
  page,
  addressOf,
  makeTowel,
}) => {
  await makeTowel("draft")

  // PostgreSQL would refuse the last one with an error.
  for (const handle of ["nothing", "towel", "%00"]) {
    const answer = await page.goto(addressOf(handle))
    expect(answer?.status(), handle).toBe(404)
  }
  await expect(page.getByText("A plain towel")).toHaveCount(0)
})

test("the preview shows a published product with its draft", async ({
  page,
  makeTowel,
  describe,
  previewOf,
}) => {
  const id = await describe(await makeTowel(), {
    fields: { description: rich(paragraph("Soft linen")) },
    blocks: [hero("Care")],
  })

  await page.goto(await previewOf(id))

  await expect(headings(page)).toHaveText(["Towel", "Care"])
  await expect(page.getByText("€25.00")).toBeVisible()
  await expect(photo(page, "Towel")).toHaveAttribute("src", PHOTO)
  await expect(page.getByText("Soft linen")).toBeVisible()
  await expect(page.getByText("A plain towel")).toHaveCount(0)
})

test("the preview is all in the language of the draft that it gets", async ({
  page,
  makeTowel,
  describe,
  previewOf,
  setLanguages,
  translate,
}) => {
  await setLanguages(DE, EN)
  const productId = await makeTowel()
  await translate(productId, DE, { title: "Handtuch" })
  await translate(productId, EN, { title: "Bath towel" })
  const id = await describe(productId, inBoth([gridOf(productId)]))

  const german = "Handtuch€25.00Weiches LeinenHandtuch€25.00"
  const original = "Towel€25.00Soft linenTowel€25.00"
  await page.goto(await previewOf(id, DE))
  await expect(page.getByRole("main")).toHaveText(german)
  await page.goto(await previewOf(id, EN))
  await expect(page.getByRole("main")).toHaveText(original)

  // Medusa itself goes on serving a language that was removed.
  await setLanguages(EN)
  await page.goto(await previewOf(id, DE))
  await expect(page.getByRole("main")).toHaveText(original)
})

test("the preview shows a draft product without what Medusa keeps back", async ({
  page,
  makeTowel,
  describe,
  previewOf,
}) => {
  const id = await describe(await makeTowel("draft"), {
    fields: { description: rich(paragraph("Soft linen")) },
    blocks: [hero("Care")],
  })

  const answer = await page.goto(await previewOf(id))

  expect(answer?.status()).toBe(200)
  await expect(page.getByText("Soft linen")).toBeVisible()
  await expect(headings(page)).toHaveText(["Care"])
  await expect(page.getByRole("img")).toHaveCount(0)
  await expect(page.getByText("€25.00")).toHaveCount(0)
})
