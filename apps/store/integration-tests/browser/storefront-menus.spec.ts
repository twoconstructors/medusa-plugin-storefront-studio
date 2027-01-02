/** Languages in the addresses of the example storefront, and its two menus. */
import type { Page } from "@playwright/test"
import { ENTRIES } from "./editor"
import { hero, paragraph, previewAddress, textBlock } from "./preview"
import { test as base } from "./products"
import { expect, setLocales } from "./test"

const DE = "de-DE"
const LV = "lv-LV"
const EN = "en-US"

type Texts = Record<string, string>

const test = base.extend<{
  /** Opens a path of the storefront, and gives back the status. */
  visit: (path: string) => Promise<number | undefined>
  /** Creates and publishes an entry, and gives back its id. */
  publish: (entry: object, content?: object) => Promise<string>
  /** Publishes a page with a heading, which can have a German address. */
  publishPage: (slug: string, german?: string, more?: object) => Promise<string>
  setLanguages: (...codes: string[]) => Promise<void>
}>({
  visit: async ({ page }, use) => {
    await use(async (path) =>
      (
        await page.goto(`${process.env.BROWSER_TEST_STOREFRONT_URL}${path}`)
      )?.status()
    )
  },
  publish: async ({ post }, use) => {
    await use(async (input, content = {}) => {
      const { entry } = await post(ENTRIES, input)
      await post(`${ENTRIES}/${entry.id}`, { revision: 1, ...content })
      await post(`${ENTRIES}/${entry.id}/publish`, { revision: 2 })
      return entry.id
    })
  },
  publishPage: async ({ publish }, use) => {
    await use((slug, german, more = {}) =>
      publish(
        { type: "page" },
        {
          title: `Page ${slug}`,
          slug,
          blocks: [hero(`About ${slug}`)],
          ...(german !== undefined && {
            translations: { [DE]: { slug: german, title: { value: german } } },
          }),
          ...more,
        }
      )
    )
  },
  setLanguages: async ({ get, post }, use) => {
    await use((...codes) => setLocales(get, post, ...codes))
    await setLocales(get, post)
  },
})

const item = (depth: number, label: string, link = "", german: Texts = {}) => ({
  fields: { label, link, depth },
  translations: {
    [DE]: Object.fromEntries(
      Object.entries(german).map(([name, value]) => [name, { value }])
    ),
  },
})
const menuOf = (...items: object[]) => ({ title: "Main", fields: { items } })
const menu = (page: Page, name = "Main") =>
  page.getByRole("navigation", { name, exact: true })
const main = (page: Page) => page.getByRole("main")
/** The path that the page is at. */
const expectAt = (page: Page, path: string) =>
  expect(page).toHaveURL(`${process.env.BROWSER_TEST_STOREFRONT_URL}${path}`)

test("the header and the footer have their menus, in the visitor's language", async ({
  page,
  visit,
  post,
  publish,
  publishPage,
  setLanguages,
}) => {
  await setLanguages(EN, DE)
  const about = await publishPage("about", "ueber-uns")
  const care = await publishPage("care")
  await visit("/about")
  // Nobody has made a menu yet.
  await expect(main(page)).toContainText("About about")
  await expect(
    page.getByRole("navigation", { name: /^(Main|More)$/ })
  ).toHaveCount(0)

  await publish(
    { type: "menu", role: "header", title: "Main" },
    menuOf(
      item(0, "Company", "", { label: "Firma" }),
      item(1, "", `page:${about}`),
      item(2, "Care", `page:${care}`, { label: "Pflege" }),
      item(0, "Outside", "https://example.com/linen")
    )
  )
  await publish(
    { type: "menu", role: "footer", title: "Bottom" },
    menuOf(item(0, "Typed", "/care"))
  )
  await visit("/about")
  const company = menu(page).getByRole("listitem").filter({ hasText: "Company" })
  await expect(company.first().locator("> span")).toHaveText("Company")
  // The item of the third level is in that of the second, in that of the first.
  await expect(menu(page).locator("ul ul ul").getByRole("link")).toHaveText(
    "Care"
  )
  for (const [name, href] of [
    ["Page about", "/about"],
    ["Care", "/care"],
    ["Outside", "https://example.com/linen"],
  ]) {
    await expect(menu(page).getByRole("link", { name })).toHaveAttribute(
      "href",
      href
    )
  }
  await expect(menu(page, "More").getByRole("link")).toHaveText(["Typed"])

  await visit("/de/ueber-uns")
  await expect(menu(page).locator("> ul > li > span")).toHaveText("Firma")
  await expect(menu(page).getByRole("link", { name: "ueber-uns" })).toHaveAttribute(
    "href",
    "/de/ueber-uns"
  )
  await expect(menu(page, "More").getByRole("link")).toHaveAttribute(
    "href",
    "/de/care"
  )
  await menu(page).getByRole("link", { name: "Pflege" }).click()
  await expectAt(page, "/de/care")
  await expect(main(page)).toContainText("About care")

  // A page that is taken offline is gone from the menu, with what is below it.
  await post(`${ENTRIES}/${about}/unpublish`, {})
  await visit("/care")
  await expect(menu(page).getByRole("link")).toHaveText(["Outside"])
})

test("each page is at the address of its language", async ({
  page,
  visit,
  post,
  publishPage,
  setLanguages,
}) => {
  await setLanguages(EN, DE, LV)
  await publishPage("about", "ueber-uns")
  const home = await publishPage("home", undefined, {
    translations: {
      [DE]: { title: { value: "Startseite" } },
      [LV]: { is_enabled: false },
    },
  })
  await post("/admin/content/placements", {
    role: "homepage",
    entry_id: home,
    sales_channel_id: null,
  })
  for (const [path, status, title] of [
    ["/", 200, "Page home"],
    ["/de", 200, "Startseite"],
    // It is off there, and there is always a homepage.
    ["/lv", 200, "Page home"],
    ["/about", 200, "Page about"],
    ["/de/ueber-uns", 200, "ueber-uns"],
    ["/lv/about", 200, "Page about"],
    ["/ueber-uns", 404],
    ["/de/about", 404],
    ["/de/nothing", 404],
    // No languages of the store.
    ["/fr", 404],
    ["/fr/about", 404],
    ["/de-de/ueber-uns", 404],
  ] as const) {
    expect(await visit(path), path).toBe(status)
    if (title) {
      await expect(page, path).toHaveTitle(title)
    }
  }
  // Each has one address.
  for (const [path, address] of [
    ["/home", "/"],
    ["/de/home", "/de"],
    ["/en", "/"],
    ["/en/about", "/about"],
  ]) {
    await visit(path)
    await expectAt(page, address)
  }
})

test("a link in the content stays in the language", async ({
  page,
  visit,
  post,
  publish,
  publishPage,
  setLanguages,
}) => {
  await setLanguages(EN, DE)
  const about = await publishPage("about", "ueber-uns")
  await publish(
    { type: "settings" },
    {
      fields: {
        site_name: "Baltic",
        social_links: [{ fields: { network: "other", link: `page:${about}` } }],
      },
    }
  )
  const linkMark = (href: string) => ({ type: "link", attrs: { href } })
  const blocks = [
    hero("In German", { button_label: "Deutsch", button_link: "/de?a=1" }),
    hero("Look", { button_label: "About", button_link: `page:${about}` }),
    hero("Write", { button_label: "Write", button_link: "mailto:a@b.example" }),
    textBlock(paragraph("In a text", linkMark("/ueber-uns"))),
  ]
  const id = await publishPage("links", undefined, { blocks })
  const link = (name: string) =>
    page.getByRole("link", { name, exact: true })

  await visit("/links")
  await expect(link("About")).toHaveAttribute("href", "/about")
  await expect(link("Baltic")).toHaveAttribute("href", "/")
  await expect(link("In a text")).toHaveAttribute("href", "/ueber-uns")

  await visit("/de/links")
  await expect(link("Baltic")).toHaveAttribute("href", "/de")
  await expect(link("Write")).toHaveAttribute("href", "mailto:a@b.example")
  // Typed with its language already.
  await expect(link("Deutsch")).toHaveAttribute("href", "/de?a=1")
  await expect(link("In a text")).toHaveAttribute("href", "/de/ueber-uns")
  await expect(link("/ueber-uns")).toHaveAttribute(
    "href",
    "/de/ueber-uns"
  )
  await link("About").click()
  await expectAt(page, "/de/ueber-uns")

  const { token } = await post(`${ENTRIES}/${id}/preview-token`, {})
  await page.goto(previewAddress({ type: "page", id, token, locale: DE }))
  await expect(link("About")).toHaveAttribute("href", "/de/ueber-uns")
})

test("two kinds of one language have their whole codes", async ({
  page,
  visit,
  publishPage,
  setLanguages,
}) => {
  await setLanguages(EN, DE, "de-AT")
  await publishPage("about", "ueber-uns")
  expect(await visit("/de/ueber-uns")).toBe(404)
  expect(await visit("/de-de/ueber-uns")).toBe(200)
  expect(await visit("/de-at/about")).toBe(200)
  await expect(page).toHaveTitle("Page about")
})
