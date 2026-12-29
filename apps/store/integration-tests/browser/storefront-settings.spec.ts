/** The site settings around the pages of the example storefront. */
import type { Page } from "@playwright/test"
import { ENTRIES } from "./editor"
import { storeImage } from "./images"
import { hero, previewAddress } from "./preview"
import { test as base } from "./products"
import { expect, setLocales } from "./test"

const DE = "de-DE"
const THUMBNAIL = "https://images.example.com/towel.png"
/** The server names a file itself, so the alt text tells which image it is. */
const STORED = /\/static\/.+\.png$/

type Content = { fields: object; translations?: object }

const test = base.extend<{
  /** Opens a path of the storefront, and gives back the status. */
  visit: (path: string) => Promise<number | undefined>
  /** Publishes the default settings, and gives back their id. */
  publishSettings: (content: Content) => Promise<string>
  /** Publishes a page with a Hero, and gives back its id. */
  publishPage: (slug: string, fields?: object) => Promise<string>
  /** Makes a product that visitors can see, at `/products/towel`. */
  makeTowel: (more?: object) => Promise<string>
  /** Chooses the store's languages, which the test's end takes out again. */
  setLanguages: (...codes: string[]) => Promise<void>
}>({
  visit: async ({ page }, use) => {
    await use(async (path) =>
      (
        await page.goto(`${process.env.BROWSER_TEST_STOREFRONT_URL}${path}`)
      )?.status()
    )
  },
  publishSettings: async ({ post }, use) => {
    await use(async (content) => {
      const { entry } = await post(ENTRIES, { type: "settings" })
      await post(`${ENTRIES}/${entry.id}`, { revision: 1, ...content })
      await post(`${ENTRIES}/${entry.id}/publish`, { revision: 2 })
      return entry.id
    })
  },
  publishPage: async ({ post }, use) => {
    await use(async (slug, fields = {}) => {
      const { entry } = await post(ENTRIES, {
        type: "page",
        title: `Page ${slug}`,
        slug,
        fields,
        blocks: [hero("Welcome")],
      })
      await post(`${ENTRIES}/${entry.id}/publish`, { revision: 1 })
      return entry.id
    })
  },
  makeTowel: async ({ get, makeProducts }, use) => {
    await use(async (more = {}) => {
      const { sales_channels } = await get("/admin/sales-channels")
      const [id] = await makeProducts({
        title: "Towel",
        handle: "towel",
        sales_channels: [{ id: sales_channels[0].id }],
        ...more,
      })
      return id
    })
  },
  setLanguages: async ({ get, post }, use) => {
    await use((...codes) => setLocales(get, post, ...codes))
    await setLocales(get, post)
  },
})

const social = (network: string, link: string, translations: object = {}) => ({
  fields: { network, link },
  translations,
})

const header = (page: Page) => page.getByRole("banner")
const footer = (page: Page) => page.getByRole("contentinfo")
const announcement = (page: Page) => page.locator(".announcement")
const footerLink = (page: Page, name: string) =>
  footer(page).getByRole("link", { name, exact: true })
const expectMeta = (page: Page, name: string, content: string | RegExp) =>
  expect(
    page.locator(`meta[name="${name}"], meta[property="${name}"]`)
  ).toHaveAttribute("content", content)
const expectNoMeta = (page: Page, name: string) =>
  expect(
    page.locator(`meta[name="${name}"], meta[property="${name}"]`)
  ).toHaveCount(0)

test("every page has the header, the announcement and the footer", async ({
  page,
  request,
  visit,
  post,
  publishSettings,
  publishPage,
  makeTowel,
}) => {
  const logo = await storeImage(request, "logo.png", { alt: "Baltic Linen" })
  await publishSettings({
    fields: {
      site_name: "Baltic",
      logo,
      announcement: "Free shipping this week",
      footer_text: "Linen\nsince 1990",
      email: "hello@example.com",
      phone: "+44 (0)20 7946-0000",
      social_links: [
        social("tiktok", "https://tiktok.example.com/linen"),
        social("other", "https://www.example.org/linen"),
        social("other", "/blog"),
      ],
    },
  })
  const id = await publishPage("home")
  await post("/admin/content/placements", {
    role: "homepage",
    entry_id: id,
    sales_channel_id: null,
  })
  await publishPage("about")
  await makeTowel()
  const { entry: draft } = await post(ENTRIES, {
    type: "page",
    blocks: [hero("Not published yet")],
  })
  const { token } = await post(`${ENTRIES}/${draft.id}/preview-token`, {})
  const preview = new URL(previewAddress({ type: "page", id: draft.id, token }))

  for (const [path, status, text] of [
    ["/", 200, "Welcome"],
    ["/about", 200, "Welcome"],
    ["/products/towel", 200, "Towel"],
    [`${preview.pathname}${preview.search}`, 200, "Not published yet"],
    ["/nothing", 404, "This page could not be found."],
    ["/products/nothing", 404, "This page could not be found."],
  ] as const) {
    expect(await visit(path), path).toBe(status)
    await expect(page.getByRole("main"), path).toContainText(text)
    await expect(announcement(page), path).toHaveText("Free shipping this week")
    const image = header(page)
      .getByRole("link", { name: "Baltic Linen" })
      .getByRole("img")
    await expect(image, path).toHaveAttribute("src", STORED)
    await expect(footer(page), path).toContainText("since 1990")
  }

  await visit("/about")
  const [above, below] = [
    await announcement(page).boundingBox(),
    await header(page).boundingBox(),
  ]
  expect(above!.y + above!.height).toBeLessThanOrEqual(below!.y)
  // On two lines, as the editor wrote it.
  expect(await footer(page).locator("p").innerText()).toBe("Linen\nsince 1990")
  for (const [name, href] of [
    ["hello@example.com", "mailto:hello@example.com"],
    ["+44 (0)20 7946-0000", "tel:+442079460000"],
    ["TikTok", "https://tiktok.example.com/linen"],
    ["example.org", "https://www.example.org/linen"],
    ["/blog", "/blog"],
  ]) {
    await expect(footerLink(page, name)).toHaveAttribute("href", href)
  }
  await expect(footer(page).getByRole("listitem")).toHaveText([
    "TikTok",
    "example.org",
    "/blog",
  ])

  await header(page).getByRole("link").click()
  await expect(page).toHaveURL(`${process.env.BROWSER_TEST_STOREFRONT_URL}/`)
})

test("a part that is empty is left out", async ({
  page,
  request,
  visit,
  post,
  publishSettings,
  publishPage,
}) => {
  await publishPage("about")
  const id = await publishSettings({ fields: { site_name: "Baltic" } })

  await visit("/about")
  await expect(header(page)).toHaveText("Baltic")
  await expect(header(page).getByRole("img")).toHaveCount(0)
  await expect(announcement(page)).toHaveCount(0)
  await expect(footer(page)).toHaveCount(0)

  // The name stands in for an alt text. There is a footer with only a phone.
  await post(`${ENTRIES}/${id}`, {
    revision: 2,
    fields: {
      site_name: "Baltic",
      logo: await storeImage(request, "logo.png"),
      phone: "112",
    },
  })
  await post(`${ENTRIES}/${id}/publish`, { revision: 3 })
  await visit("/about")
  await expect(header(page).getByRole("img", { name: "Baltic" })).toHaveCount(1)
  await expect(footer(page)).toHaveText("112")
  await expect(footer(page).getByRole("paragraph")).toHaveCount(0)
  await expect(footer(page).getByRole("list")).toHaveCount(0)
})

// `contact.unit.spec.ts` has the other forms of both.
test("a contact detail adds nothing to its link", async ({
  page,
  visit,
  post,
  publishSettings,
  publishPage,
}) => {
  await publishPage("about")
  const email = "a+b@example.com"
  const id = await publishSettings({ fields: { site_name: "Baltic", email } })

  await visit("/about")
  await expect(footerLink(page, email)).toHaveAttribute(
    "href",
    "mailto:a%2Bb@example.com"
  )

  // What is more than an address or a number is shown without a link.
  for (const [revision, email, phone] of [
    [2, "a+b@example.com?bcc=x&subject=y", "*21*123#"],
    [3, "Write to a@example.com", "123 ext. 4"],
  ] as const) {
    await post(`${ENTRIES}/${id}`, {
      revision,
      fields: { site_name: "Baltic", email, phone },
    })
    await post(`${ENTRIES}/${id}/publish`, { revision: revision + 1 })
    await visit("/about")
    await expect(footer(page)).toHaveText(`${email}${phone}`)
    await expect(footer(page).getByRole("link")).toHaveCount(0)
  }
})

test("the default texts for search engines are for a page without its own", async ({
  page,
  request,
  visit,
  publishSettings,
  publishPage,
  makeTowel,
}) => {
  const share = await storeImage(request, "share.png", { alt: "Our shop" })
  const own = await storeImage(request, "own.png", { alt: "Our people" })
  await publishSettings({
    fields: {
      site_name: "Baltic",
      seo_title: "Linen for every day",
      seo_description: "Woven in Riga",
      seo_image: share,
    },
  })
  await publishPage("plain")
  await publishPage("own", {
    seo_title: "Our people at work",
    seo_description: "Who we are",
    seo_image: own,
    hide_from_search: true,
  })

  await visit("/plain")
  // Its own title comes first.
  await expect(page).toHaveTitle("Page plain")
  await expectMeta(page, "description", "Woven in Riga")
  await expectMeta(page, "og:title", "Page plain")
  await expectMeta(page, "og:description", "Woven in Riga")
  await expectMeta(page, "og:image", STORED)
  await expectMeta(page, "og:image:alt", "Our shop")
  await expectNoMeta(page, "robots")

  await visit("/own")
  await expect(page).toHaveTitle("Our people at work")
  await expectMeta(page, "description", "Who we are")
  await expectMeta(page, "og:image", STORED)
  await expectMeta(page, "og:image:alt", "Our people")
  await expectMeta(page, "robots", "noindex")

  // There is no title to come first.
  expect(await visit("/nothing")).toBe(404)
  await expect(page).toHaveTitle("Linen for every day")

  await makeTowel()
  await visit("/products/towel")
  await expect(page).toHaveTitle("Towel")
  await expectMeta(page, "description", "Woven in Riga")
  await expectMeta(page, "og:image:alt", "Our shop")
})

test("a product is shared with its own text and picture", async ({
  page,
  request,
  visit,
  publishSettings,
  makeTowel,
}) => {
  await publishSettings({
    fields: {
      site_name: "Baltic",
      seo_description: "Woven in Riga",
      seo_image: await storeImage(request, "share.png"),
    },
  })
  await makeTowel({ description: "A plain towel", thumbnail: THUMBNAIL })

  await visit("/products/towel")

  await expectMeta(page, "description", "A plain towel")
  await expectMeta(page, "og:image", THUMBNAIL)
})

test("the settings are in the page's language", async ({
  page,
  visit,
  post,
  setLanguages,
  publishSettings,
  makeTowel,
}) => {
  await setLanguages(DE, "en-US")
  const text = (value: string) => ({ value })
  const fields = {
    site_name: "Shop",
    announcement: "Free shipping",
    footer_text: "Since 1990",
    seo_description: "Woven in Riga",
    social_links: [
      social("x", "https://x.example.com/en", {
        [DE]: { link: text("https://x.example.com/de") },
      }),
    ],
  }
  const german = {
    site_name: text("Laden"),
    announcement: text("Kostenloser Versand"),
    seo_description: text("In Riga gewebt"),
  }
  const id = await publishSettings({
    fields,
    translations: { [DE]: { fields: german } },
  })
  const towel = await makeTowel()
  const expectIn = async (path: string, texts: string[]) => {
    await visit(path)
    const [name, news, description, link] = texts
    await expect(header(page), path).toHaveText(name)
    await expect(announcement(page), path).toHaveText(news)
    // It has no translation.
    await expect(footer(page), path).toContainText("Since 1990")
    await expectMeta(page, "description", description)
    await expect(footerLink(page, "X"), path).toHaveAttribute("href", link)
  }
  const original = [
    "Shop",
    "Free shipping",
    "Woven in Riga",
    "https://x.example.com/en",
  ]
  const translated = [
    "Laden",
    "Kostenloser Versand",
    "In Riga gewebt",
    "https://x.example.com/de",
  ]

  await expectIn("/products/towel", original)
  await expectIn(`/products/towel?locale=${DE}`, translated)
  await expectIn("/products/towel?locale=fr-FR", original)

  // The preview is in the language of the draft.
  const { entry } = await post(ENTRIES, { type: "product", product_id: towel })
  const { token } = await post(`${ENTRIES}/${entry.id}/preview-token`, {})
  await page.goto(
    previewAddress({ type: "product", id: entry.id, token, locale: DE })
  )
  await expect(header(page)).toHaveText("Laden")

  // Settings that are off in a language are there in the original.
  await post(`${ENTRIES}/${id}`, {
    revision: 2,
    fields,
    translations: { [DE]: { is_enabled: false, fields: german } },
  })
  await post(`${ENTRIES}/${id}/publish`, { revision: 3 })
  await expectIn(`/products/towel?locale=${DE}`, original)
})

test("without settings there is only the page", async ({
  page,
  visit,
  post,
  sql,
  publishPage,
  makeTowel,
}) => {
  await publishPage("about")
  await makeTowel()
  const expectOnlyPages = async () => {
    for (const [path, status, title] of [
      ["/about", 200, "Page about"],
      ["/products/towel", 200, "Towel"],
      ["/nothing", 404, "Test storefront"],
    ] as const) {
      expect(await visit(path), path).toBe(status)
      await expect(page, path).toHaveTitle(title)
      await expect(page.getByRole("main"), path).toHaveCount(1)
      await expect(header(page), path).toHaveCount(0)
      await expect(announcement(page), path).toHaveCount(0)
      await expect(footer(page), path).toHaveCount(0)
      await expectNoMeta(page, "description")
      await expectNoMeta(page, "og:image")
    }
  }

  await expectOnlyPages()
  // A draft is not for visitors.
  const { entry } = await post(ENTRIES, { type: "settings" })
  await post(`${ENTRIES}/${entry.id}`, {
    revision: 1,
    fields: { site_name: "Secret", announcement: "Secret" },
  })
  await expectOnlyPages()

  await post(`${ENTRIES}/${entry.id}/publish`, { revision: 2 })
  await visit("/about")
  await expect(header(page)).toHaveText("Secret")
  // Medusa answers with an error as soon as it reads the row of the settings.
  // It looks into the table for a page too, so that has to go on working.
  await sql(`
    alter table storefront_studio_settings rename to settings_away;
    create function fail_for(id text) returns boolean stable language plpgsql
      as $$ begin raise exception 'The settings are broken'; end $$;
    create view storefront_studio_settings as
      select * from settings_away where fail_for(id)`)
  try {
    await expectOnlyPages()
  } finally {
    await sql(`
      drop view storefront_studio_settings;
      drop function fail_for;
      alter table settings_away rename to storefront_studio_settings`)
  }
})
