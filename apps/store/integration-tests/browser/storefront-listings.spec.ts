/**
 * The pages of collections and categories on the example storefront, and their
 * previews.
 */
import type { Page } from "@playwright/test"
import { ENTRIES } from "./editor"
import { hero, paragraph, previewAddress } from "./preview"
import { test as base } from "./products"
import { expect, setLocales } from "./test"

const DE = "de-DE"
/** The language of the originals, which is the store's `defaultLocale`. */
const EN = "en-US"

type Kind = "collection" | "category"
const KINDS = {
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

const test = base.extend<{
  /** One called "Summer", with a towel in it that visitors can see. */
  makeSummer: (kind: Kind, more?: object) => Promise<string>
  /** Creates its content, saves it, and gives back the entry's id. */
  write: (kind: Kind, recordId: string, draft: object) => Promise<string>
  previewOf: (kind: Kind, id: string, locale?: string) => Promise<string>
  /** Chooses the store's languages, which the test's end takes out again. */
  setLanguages: (...codes: string[]) => Promise<void>
  /** Translates a record in Medusa, into German unless another is given. */
  translate: (
    reference: string,
    id: string,
    texts: object,
    locale_code?: string
  ) => Promise<void>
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
  previewOf: async ({ post }, use) => {
    await use(async (type, id, locale) => {
      const { token } = await post(`${ENTRIES}/${id}/preview-token`, {})
      return previewAddress({ type, id, token, ...(locale && { locale }) })
    })
  },
  setLanguages: async ({ get, post }, use) => {
    await use((...codes) => setLocales(get, post, ...codes))
    await setLocales(get, post)
  },
  translate: async ({ post }, use) => {
    await use(async (reference, reference_id, translations, locale_code = DE) => {
      await post("/admin/translations/batch", {
        create: [{ reference, reference_id, locale_code, translations }],
      })
    })
  },
})

const rich = (text: string) =>
  JSON.stringify({ type: "doc", content: [paragraph(text)] })

/** A text in English and in German, and a banner below it. */
const DRAFT = {
  fields: { description: rich("Light linen") },
  blocks: [hero("New in")],
  translations: {
    [DE]: { fields: { description: { value: rich("Leichtes Leinen") } } },
  },
}

const main = (page: Page) => page.getByRole("main")
const addressOf = (path: string) =>
  `${process.env.BROWSER_TEST_STOREFRONT_URL}${path}`

for (const kind of ["collection", "category"] as const) {
  const { path, reference, name, plain, plainInGerman } = KINDS[kind]

  test(`the page of a ${kind} shows its content and its products`, async ({
    page,
    makeSummer,
    write,
    setLanguages,
    translate,
    post,
  }) => {
    await setLanguages(DE, EN)
    const id = await makeSummer(kind)
    await translate(reference, id, {
      [name]: "Sommer",
      ...(plainInGerman && { description: plainInGerman }),
    })
    await translate(reference, id, { [name]: "US summer" }, EN)
    const expectAt = async (address: string, title: string, text: string) => {
      expect((await page.goto(addressOf(address)))?.status()).toBe(200)
      await expect(page).toHaveTitle(title)
      await expect(main(page), address).toHaveText(text)
    }

    // Only with what Medusa has, also while the content is a draft.
    const entry = await write(kind, id, DRAFT)
    await expectAt(path, "Summer", `Summer${plain}Towel€25.00`)
    await expectAt(`/de${path}`, "Sommer", `Sommer${plainInGerman}Towel€25.00`)

    await post(`${ENTRIES}/${entry}/publish`, { revision: 2 })
    await expectAt(path, "Summer", "SummerLight linenNew inTowel€25.00")
    await expectAt(
      `/de${path}`,
      "Sommer",
      "SommerLeichtes LeinenNew inTowel€25.00"
    )
    // The plugin has only the original in the language of the originals.
    await expectAt(`/en${path}`, "Summer", "SummerLight linenNew inTowel€25.00")
    await page.goto(addressOf(`/de${path}`))
    await page.getByRole("link", { name: "Towel" }).click()
    await expect(page).toHaveURL(addressOf("/de/products/towel"))

    for (const missing of [`/fr${path}`, path.replace("summer", "winter")]) {
      const answer = await page.goto(addressOf(missing))
      expect(answer?.status(), missing).toBe(404)
    }
  })

  test(`the preview shows a ${kind} with its draft`, async ({
    page,
    makeSummer,
    write,
    previewOf,
    setLanguages,
    translate,
  }) => {
    await setLanguages(DE, EN)
    const id = await makeSummer(kind)
    await translate(reference, id, { [name]: "Sommer" })
    const entry = await write(kind, id, DRAFT)

    await page.goto(await previewOf(kind, entry))
    await expect(main(page)).toHaveText("SummerLight linenNew inTowel€25.00")
    await page.goto(await previewOf(kind, entry, DE))
    await expect(main(page)).toHaveText(
      "SommerLeichtes LeinenNew inTowel€25.00"
    )
  })
}

test("a category with blocks alone keeps Medusa's plain description", async ({
  page,
  makeSummer,
  write,
  post,
}) => {
  const id = await makeSummer("category")
  const entry = await write("category", id, {
    fields: { description: "" },
    blocks: [hero("New in")],
  })
  await post(`${ENTRIES}/${entry}/publish`, { revision: 2 })

  await page.goto(addressOf(KINDS.category.path))
  await expect(main(page)).toHaveText("SummerFor warm daysNew inTowel€25.00")
})

test("a category that is not active is not found, and its preview has the draft alone", async ({
  page,
  makeSummer,
  write,
  previewOf,
}) => {
  const id = await makeSummer("category", { is_active: false })
  const entry = await write("category", id, DRAFT)

  const answer = await page.goto(addressOf(KINDS.category.path))
  expect(answer?.status()).toBe(404)

  await page.goto(await previewOf("category", entry))
  await expect(main(page)).toHaveText("Light linenNew in")
})
