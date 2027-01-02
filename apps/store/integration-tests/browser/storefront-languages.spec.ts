/** What the example storefront says about the languages of a page. */
import type { Page } from "@playwright/test"
import { ENTRIES } from "./editor"
import { hero, previewAddress } from "./preview"
import { test as base } from "./products"
import { expect, setLocales } from "./test"

const DE = "de-DE"
const LV = "lv-LV"
const EN = "en-US"

const test = base.extend<{
  /** Opens a path of the storefront, and gives back the status. */
  visit: (path: string) => Promise<number | undefined>
  /** Creates and publishes an entry, and gives back its id. */
  publish: (entry: { type: string } & Record<string, unknown>) => Promise<string>
  setLanguages: (...codes: string[]) => Promise<void>
}>({
  visit: async ({ page }, use) => {
    await use(async (path) => (await page.goto(site(path)))?.status())
  },
  publish: async ({ post }, use) => {
    await use(async ({ type, ...content }) => {
      const { entry } = await post(ENTRIES, { type })
      await post(`${ENTRIES}/${entry.id}`, { revision: 1, ...content })
      await post(`${ENTRIES}/${entry.id}/publish`, { revision: 2 })
      return entry.id
    })
  },
  setLanguages: async ({ get, post }, use) => {
    await use((...codes) => setLocales(get, post, ...codes))
    await setLocales(get, post)
  },
})

const site = (path: string) =>
  `${process.env.BROWSER_TEST_STOREFRONT_URL}${path}`

const about = {
  type: "page",
  title: "About us",
  slug: "about",
  blocks: [hero("About us")],
  translations: {
    [DE]: { slug: "ueber-uns" },
    [LV]: { is_enabled: false },
  },
}

/** What a page tells search engines, and the languages that it offers. */
async function languagesOf(page: Page) {
  const alternates = page.locator('link[rel="alternate"][hreflang]')
  return {
    lang: await page.locator("html").getAttribute("lang"),
    canonical: await page
      .locator('link[rel="canonical"]')
      .evaluateAll((links) => links.map((link) => link.getAttribute("href"))),
    alternates: Object.fromEntries(
      await alternates.evaluateAll((links) =>
        links.map((link) => [
          link.getAttribute("hreflang"),
          link.getAttribute("href"),
        ])
      )
    ),
  }
}

const switcher = (page: Page) =>
  page.getByRole("navigation", { name: "Languages" }).getByRole("link")

test("a page names its language, its own address and its other languages", async ({
  page,
  visit,
  publish,
  setLanguages,
}) => {
  await setLanguages(EN, DE, LV)
  await publish(about)
  const alternates = {
    [EN]: site("/about"),
    [DE]: site("/de/ueber-uns"),
    "x-default": site("/about"),
  }

  await visit("/about?utm_source=a")
  expect(await languagesOf(page)).toEqual({
    lang: EN,
    canonical: [site("/about")],
    alternates,
  })
  await expect(switcher(page)).toHaveText(["American English", "Deutsch (Deutschland)"])
  await expect(switcher(page).first()).toHaveAttribute("aria-current", "true")

  await switcher(page).nth(1).click()
  await expect(page).toHaveURL(site("/de/ueber-uns"))
  expect(await languagesOf(page)).toEqual({
    lang: DE,
    canonical: [site("/de/ueber-uns")],
    alternates,
  })
  await expect(switcher(page).nth(1)).toHaveAttribute("aria-current", "true")
  await expect(switcher(page).first()).not.toHaveAttribute("aria-current")
  await switcher(page).first().click()
  await expect(page).toHaveURL(site("/about"))
})

test("a homepage that is off in a language says that it is in the original", async ({
  page,
  visit,
  post,
  publish,
  setLanguages,
}) => {
  await setLanguages(EN, DE, LV)
  const id = await publish({ ...about, title: "Home", slug: "home" })
  await publish({ type: "settings", fields: { site_name: "Baltic" } })
  await post("/admin/content/placements", {
    role: "homepage",
    entry_id: id,
    sales_channel_id: null,
  })
  const alternates = {
    [EN]: site("/"),
    [DE]: site("/de"),
    "x-default": site("/"),
  }

  await visit("/")
  expect(await languagesOf(page)).toEqual({
    lang: EN,
    canonical: [site("/")],
    alternates,
  })
  await visit("/lv")
  expect(await languagesOf(page)).toEqual({
    lang: LV,
    canonical: [site("/")],
    alternates,
  })
  await expect(page.getByRole("main")).toHaveAttribute("lang", EN)
  await visit("/de")
  await expect(page.getByRole("main")).not.toHaveAttribute("lang")
})

test("a product and a list are in every language of the store", async ({
  page,
  visit,
  get,
  publish,
  makeProducts,
  setLanguages,
}) => {
  await setLanguages(EN, DE)
  const { sales_channels } = await get("/admin/sales-channels")
  await makeProducts({
    title: "Towel",
    handle: "towel",
    sales_channels: [{ id: sales_channels[0].id }],
  })
  for (const path of ["/products/towel", "/blog", "/locations"]) {
    const alternates = {
      [EN]: site(path),
      [DE]: site(`/de${path}`),
      "x-default": site(path),
    }
    for (const [prefix, lang] of [
      ["", EN],
      ["/de", DE],
    ]) {
      expect(await visit(prefix + path)).toBe(200)
      expect(await languagesOf(page), prefix + path).toEqual({
        lang,
        canonical: [site(prefix + path)],
        alternates,
      })
      await expect(switcher(page)).toHaveText([
        "American English",
        "Deutsch (Deutschland)",
      ])
    }
    // The language of the originals has no address of its own.
    expect(await visit(`/en${path}`)).toBe(200)
    expect((await languagesOf(page)).canonical).toEqual([site(path)])
    await expect(switcher(page).first()).toHaveAttribute("aria-current", "true")
  }
})

test("another page of the blog has an address of its own", async ({
  page,
  visit,
  publish,
  setLanguages,
}) => {
  await setLanguages(EN, DE)
  for (let n = 1; n <= 11; n++) {
    await publish({ type: "post", title: `Post ${n}`, slug: `post-${n}` })
  }
  expect(await visit("/de/blog?page=2")).toBe(200)
  expect(await languagesOf(page)).toEqual({
    lang: DE,
    canonical: [site("/de/blog?page=2")],
    alternates: {},
  })
})

test("a store with one language offers none, and a page that is missing keeps the language", async ({
  page,
  visit,
  publish,
  setLanguages,
}) => {
  await publish({ ...about, translations: {} })
  await visit("/about")
  expect(await languagesOf(page)).toEqual({
    lang: EN,
    canonical: [site("/about")],
    alternates: {},
  })
  await expect(switcher(page)).toHaveCount(0)

  await setLanguages(EN, DE)
  await publish({
    type: "settings",
    fields: { site_name: "Baltic" },
  })
  expect(await visit("/de/nothing")).toBe(404)
  await expect(page.locator("html")).toHaveAttribute("lang", DE)
  await expect(page.getByRole("link", { name: "Baltic" })).toHaveAttribute(
    "href",
    "/de"
  )
})

test("the routes behind an address cannot be opened", async ({
  page,
  visit,
  post,
  publish,
  setLanguages,
}) => {
  await setLanguages(EN, DE)
  const id = await publish(about)
  for (const path of [
    "/original/about",
    `/${DE}/ueber-uns`,
    "/preview/original",
    "/de/preview",
    "/api/nothing",
  ]) {
    expect(await visit(path), path).toBe(404)
  }
  const { token } = await post(`${ENTRIES}/${id}/preview-token`, {})
  await page.goto(previewAddress({ type: "page", id, token, locale: DE }))
  await expect(page.locator("html")).toHaveAttribute("lang", DE)
  await expect(switcher(page)).toHaveCount(2)
})
