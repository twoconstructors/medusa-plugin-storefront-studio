/** The product page of the example storefront, and the preview of one. */
import type { Page } from "@playwright/test"
import { ENTRIES } from "./editor"
import { hero, paragraph, previewAddress } from "./preview"
import { test as base } from "./products"
import { expect, setLocales } from "./test"

const DE = "de-DE"
const PHOTO = "https://images.example.com/towel.png"

type Draft = { fields?: object; blocks?: object[]; translations?: object }

const test = base.extend<{
  /** The address of a product's page. */
  addressOf: (handle: string) => string
  /** A product of the test's own that visitors can see, unless it is a draft. */
  makeTowel: (status?: string) => Promise<string>
  /** Creates a product's description, saves it, and gives back its entry's id. */
  describe: (productId: string, draft: Draft) => Promise<string>
  previewOf: (id: string, locale?: string) => Promise<string>
}>({
  addressOf: async ({}, use) => {
    await use(
      (handle) =>
        `${process.env.BROWSER_TEST_STOREFRONT_URL}/products/${handle}`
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
})

const rich = (...content: object[]) => JSON.stringify({ type: "doc", content })
const heading = (text: string) => ({
  type: "heading",
  attrs: { level: 2 },
  content: [{ type: "text", text }],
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
    blocks: [{ type: "product_grid", fields: { products: [id] } }],
  })
  await post(`${ENTRIES}/${entry.id}/publish`, { revision: 1 })

  await page.goto(`${process.env.BROWSER_TEST_STOREFRONT_URL}/shop`)
  await page.getByRole("link", { name: "Towel" }).click()

  await expect(page).toHaveURL(addressOf("towel"))
  await expect(headings(page)).toHaveText(["Towel"])
})

test("a product that visitors cannot see is not found", async ({
  page,
  addressOf,
  makeTowel,
}) => {
  await makeTowel("draft")

  for (const handle of ["nothing", "towel"]) {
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
  get,
  post,
}) => {
  await setLocales(get, post, DE)
  try {
    const productId = await makeTowel()
    await post("/admin/translations/batch", {
      create: [
        {
          reference: "product",
          reference_id: productId,
          locale_code: DE,
          translations: { title: "Handtuch" },
        },
      ],
    })
    const id = await describe(productId, {
      fields: { description: rich(paragraph("Soft linen")) },
      blocks: [hero("Care")],
      translations: {
        [DE]: {
          fields: {
            description: { value: rich(paragraph("Weiches Leinen")) },
          },
        },
      },
    })

    await page.goto(await previewOf(id))
    await expect(headings(page)).toHaveText(["Towel", "Care"])
    await expect(page.getByText("€25.00")).toBeVisible()
    await expect(photo(page, "Towel")).toHaveAttribute("src", PHOTO)
    await expect(page.getByText("Soft linen")).toBeVisible()
    await expect(page.getByText("A plain towel")).toHaveCount(0)

    await page.goto(await previewOf(id, DE))
    await expect(headings(page)).toHaveText(["Handtuch", "Care"])
    await expect(page.getByText("Weiches Leinen")).toBeVisible()
  } finally {
    await setLocales(get, post)
  }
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
