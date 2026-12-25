import type { Page } from "@playwright/test"
import { ENTRIES, PATH, tapHeight } from "./editor"
import { expect, openAdmin, PHONE, setLocales, test, titles } from "./test"

const LANGUAGES = "**/admin/content/languages"

const row = (page: Page, title: string) =>
  page
    .locator("tbody")
    .getByRole("row")
    .filter({ has: page.getByRole("link", { name: title, exact: true }) })
/** What the column says, which is a button when a language needs work. */
const mark = (page: Page, title: string) =>
  row(page, title).getByRole("button", { name: /ready$|^Not started$/ })
const cells = (page: Page, title: string) => row(page, title).getByRole("cell")
const columns = (page: Page) => page.getByRole("columnheader")
const tooltip = (page: Page) => page.getByRole("tooltip")
const chip = (page: Page) =>
  page.getByRole("group", { name: "Translations", exact: true })
const query = (page: Page) =>
  Object.fromEntries(new URL(page.url()).searchParams)

const translated = (value: string, original?: string) => ({
  title: { value, original },
})
const off = { is_enabled: false }

/** Pages in each state, for a store with German and French. The last is first. */
const PAGES = {
  Ready: { "de-DE": translated("Fertig"), "fr-FR": translated("Prêt") },
  "One of two": { "de-DE": translated("Eins") },
  Outdated: {
    "de-DE": translated("Alt", "Old"),
    "fr-FR": translated("Vieux", "Old"),
  },
  Untouched: {},
  "French off": { "de-DE": translated("Aus"), "fr-FR": off },
  "All off": { "de-DE": off, "fr-FR": off },
}

type Post = (path: string, body: object) => Promise<any>

async function createPages(post: Post) {
  for (const [title, translations] of Object.entries(PAGES)) {
    await post(ENTRIES, {
      type: "page",
      title,
      slug: title.toLowerCase().replaceAll(" ", "-"),
      translations,
    })
  }
}

/** Turns on options of the filter, and closes it. */
async function filterBy(page: Page, ...options: string[]) {
  await page.getByRole("button", { name: "Add filter" }).click()
  await page.getByRole("menuitem", { name: "Translations" }).click()
  const filter = page.getByRole("dialog", { name: "Translations" })
  for (const option of options) {
    await filter.getByRole("button", { name: option, exact: true }).click()
  }
  await page.keyboard.press("Escape")
  await expect(filter).toBeHidden()
}

test.describe("with two languages", () => {
  // That of the original is no translation.
  test.beforeEach(({ get, post }) =>
    setLocales(get, post, "fr-FR", "de-DE", "en-US")
  )
  test.afterEach(({ get, post }) => setLocales(get, post))

  test("the column sums up the languages that are on", async ({
    page,
    post,
  }) => {
    await createPages(post)

    await openAdmin(page, PATH)

    await expect(titles(page)).toHaveCount(6)
    // At this width, the address is below the title.
    await expect(columns(page)).toHaveText([
      "Title",
      "Status",
      "Translations",
      "Edited",
      "Actions",
    ])
    for (const [title, text] of [
      ["Ready", "All ready"],
      ["One of two", "1 of 2 ready"],
      ["Outdated", "0 of 2 ready"],
      ["Untouched", "Not started"],
      ["French off", "All ready"],
      ["All off", "All ready"],
    ]) {
      await expect(cells(page, title).nth(2)).toHaveText(text, {
        useInnerText: true,
      })
    }
    // Where nothing is left to do, there is nothing to open.
    for (const title of ["Ready", "French off", "All off"]) {
      await expect(mark(page, title)).toHaveCount(0)
    }
  })

  test("the keyboard opens what each language needs", async ({
    page,
    post,
  }) => {
    await post(ENTRIES, {
      type: "page",
      title: "About us",
      slug: "about-us",
      fields: { seo_title: "About", seo_description: "Who we are" },
      translations: {
        "de-DE": {
          title: { value: "Über uns", original: "About" },
          fields: { seo_title: { value: "Über" } },
        },
        "fr-FR": {
          title: { value: "À propos" },
          fields: {
            seo_title: { value: "À propos" },
            seo_description: { value: "Qui nous sommes" },
          },
        },
      },
    })
    await openAdmin(page, PATH)
    await expect(mark(page, "About us")).toHaveText("1 of 2 ready")
    await expect(mark(page, "About us")).toHaveAccessibleDescription(
      "German (Germany): 1 missing, 1 out of date"
    )

    await titles(page).focus()
    await page.keyboard.press("Tab")

    await expect(mark(page, "About us")).toBeFocused()
    await expect(tooltip(page)).toHaveText(
      "German (Germany): 1 missing, 1 out of date"
    )
    await page.keyboard.press("Escape")
    await expect(tooltip(page)).toHaveCount(0)

    // A key that presses it shows it again, and leaves the list open.
    await page.keyboard.press("Enter")
    await expect(tooltip(page)).toBeAttached()
    await expect(page).toHaveURL(`/app${PATH}`)
    await page.keyboard.press("Tab")
    await expect(tooltip(page)).toHaveCount(0)
  })

  test("the mouse opens it too, with every language that needs work", async ({
    page,
    post,
  }) => {
    await createPages(post)
    await openAdmin(page, PATH)

    await mark(page, "Untouched").hover()

    await expect(tooltip(page)).toContainText("German (Germany): 1 missing")
    await expect(tooltip(page)).toContainText("French (France): 1 missing")
    // A click does not close it.
    await mark(page, "Untouched").click()
    await expect(tooltip(page)).toBeAttached()
    // In steps, as a hand moves it: the tooltip itself can be pointed at too.
    await page.mouse.move(0, 0, { steps: 10 })
    await expect(tooltip(page)).toHaveCount(0)
  })

  test("the filter finds each state, and the address keeps it", async ({
    page,
    post,
  }) => {
    await post("/admin/sales-channels", { name: "Web" })
    await createPages(post)
    await openAdmin(page, PATH)
    await expect(titles(page)).toHaveCount(6)
    await page.getByRole("button", { name: "Add filter" }).click()
    await expect(page.getByRole("menuitem")).toHaveText([
      "Status",
      "Translations",
      "Sales channel",
      "Created",
      "Edited",
    ])
    await page.keyboard.press("Escape")

    for (const [option, value, found] of [
      ["All ready", "ready", ["All off", "French off", "Ready"]],
      ["Not started", "not_started", ["Untouched"]],
      ["Incomplete", "incomplete", ["Outdated", "One of two"]],
    ] as const) {
      await filterBy(page, option)
      await expect(titles(page)).toHaveText(found)
      await expect(chip(page)).toHaveText(`Translationsis${option}`)
      expect(query(page)).toEqual({ translations: value })
      await page
        .getByRole("button", { name: "Remove filter Translations" })
        .click()
      await expect(titles(page)).toHaveCount(6)
    }

    await filterBy(page, "Incomplete", "Not started")
    const isKept = async () => {
      await expect(titles(page)).toHaveText([
        "Untouched",
        "Outdated",
        "One of two",
      ])
      await expect(chip(page)).toHaveText(
        "TranslationsisIncomplete, Not started"
      )
      expect(query(page)).toEqual({ translations: "incomplete,not_started" })
    }
    await isKept()

    await page.reload()
    await isKept()

    await titles(page).first().click()
    await expect(page.getByRole("button", { name: "Close editor" })).toBeVisible()
    await expect(page).toHaveURL(/\/sfentry_\w+\?translations=/)
    await page.getByRole("button", { name: "Close editor" }).click()
    await expect(page.getByRole("dialog")).toHaveCount(0)
    await isKept()
  })

  test("a filter by translations needs the languages", async ({
    page,
    post,
  }) => {
    await createPages(post)
    await page.route(LANGUAGES, (route) =>
      route.fulfill({ status: 500, json: {} })
    )
    // The column has the codes in place of the names, and there is no filter.
    await openAdmin(page, PATH)
    await expect(mark(page, "One of two")).toHaveAccessibleDescription(
      "fr-FR: 1 missing"
    )

    // Not every page, as if the filter was not in the address.
    await page.goto(`/app${PATH}?translations=not_started`)
    const alert = page.getByRole("alert")
    await expect(alert).toContainText("The languages could not be loaded")
    await expect(titles(page)).toHaveCount(0)

    await page.unroute(LANGUAGES)
    await page.getByRole("button", { name: "Try again" }).click()
    await expect(titles(page)).toHaveText(["Untouched"])
    await expect(alert).toBeHidden()
  })

  test("a list as wide as a laptop's leaves room for every text", async ({
    page,
    post,
  }) => {
    await post("/admin/sales-channels", { name: "Web" })
    await createPages(post)
    await openAdmin(page, PATH)
    await expect(titles(page)).toHaveCount(6)

    // The address goes below the title where it has no column.
    for (const [width, hasColumn] of [
      [1280, false],
      [1600, true],
    ] as const) {
      await page.setViewportSize({ width, height: 800 })
      const address = columns(page).filter({ hasText: "Address" })
      await expect(address).toBeVisible({ visible: hasColumn })
      const texts = row(page, "Untouched").getByText("/untouched")
      await expect(texts.filter({ visible: true })).toHaveCount(1)
      for (const text of ["Not started", "All channels"]) {
        const cell = cells(page, "Untouched").filter({
          hasText: new RegExp(`^${text}`),
        })
        expect(
          await cell.evaluate((one) => one.scrollWidth <= one.clientWidth),
          `${text} at ${width}`
        ).toBe(true)
      }
      const table = (await page.getByRole("table").boundingBox())!
      expect(table.x + table.width).toBeLessThanOrEqual(width)
    }
  })

  test.describe("on a phone", () => {
    test.use({ viewport: PHONE, hasTouch: true })

    test("the badge is below the title, and a tap opens it", async ({
      page,
      post,
    }) => {
      await createPages(post)
      await openAdmin(page, PATH)
      await expect(titles(page)).toHaveCount(6)
      await expect(columns(page)).toHaveCount(0)
      const badge = mark(page, "One of two")
      const title = row(page, "One of two").getByRole("link")
      const below = (await badge.boundingBox())!
      expect(below.y).toBeGreaterThanOrEqual(
        (await title.boundingBox())!.y + (await title.boundingBox())!.height
      )
      expect(await tapHeight(badge)).toBeGreaterThanOrEqual(43)
      await expect(cells(page, "Ready").first()).toContainText("All ready")

      await badge.tap()

      await expect(tooltip(page)).toHaveText("French (France): 1 missing")
      await expect(page).toHaveURL(`/app${PATH}`)
      const table = (await page.getByRole("table").boundingBox())!
      expect(table.x + table.width).toBeLessThanOrEqual(PHONE.width)

      // A tap elsewhere closes it.
      await page.getByRole("heading", { name: "Pages", exact: true }).tap()
      await expect(tooltip(page)).toHaveCount(0)
    })
  })
})

test("a store without languages has no column and no filter", async ({
  page,
  post,
}) => {
  await createPages(post)
  // Such as an old link, from before its languages were taken out.
  await openAdmin(page, `${PATH}?translations=not_started`)

  await expect(titles(page)).toHaveCount(6)
  await expect(columns(page)).toHaveText([
    "Title",
    "Address",
    "Status",
    "Edited",
    "Actions",
  ])
  await expect(chip(page)).toBeHidden()
  await expect(page.getByRole("button", { name: "Clear all" })).toBeHidden()
  await page.getByRole("button", { name: "Add filter" }).click()
  await expect(page.getByRole("menuitem")).toHaveText([
    "Status",
    "Created",
    "Edited",
  ])
})

test("a language added meanwhile is seen without a reload", async ({
  page,
  get,
  post,
}) => {
  await createPages(post)
  await openAdmin(page, PATH)
  await expect(titles(page)).toHaveCount(6)
  await expect(columns(page)).toHaveCount(5)

  await page.getByRole("link", { name: "Orders" }).click()
  await expect(page).toHaveURL(/\/app\/orders$/)
  await setLocales(get, post, "de-DE")
  try {
    await page.goBack()
    await expect(columns(page).nth(2)).toHaveText("Translations")
    await expect(mark(page, "Untouched")).toHaveText("Not started")
  } finally {
    await setLocales(get, post)
  }
})
