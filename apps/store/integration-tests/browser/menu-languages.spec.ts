/** A menu in the store's other languages, Medusa's edits of it, and its history. */
import type { Page } from "@playwright/test"
import {
  ENTRIES,
  liveMessage,
  prompt,
  publishSummary,
  summary,
  tapHeight,
} from "./editor"
import { DE, item, PATH, test } from "./menus"
import { tooWide } from "./settings"
import { expect, openAdmin, PHONE } from "./test"

const LV = "lv-LV"

const form = (page: Page) => page.locator(".sfs-menu-editor")
const button = (page: Page, name: string | RegExp) =>
  form(page).getByRole("button", { name, exact: true })
const row = (page: Page, name: string) =>
  form(page)
    .getByRole("listitem")
    .filter({ has: page.getByText(name, { exact: true }) })
const names = (page: Page) => form(page).locator(".sfs-menu-item-text > span:first-child")
const selector = (page: Page) =>
  form(page).getByRole("combobox", { name: "Language" })
async function choose(page: Page, name: string | RegExp) {
  await selector(page).click()
  await page.getByRole("option", { name }).click()
  await expect(selector(page)).toBeFocused()
}
const translation = (page: Page) =>
  form(page).getByRole("region", { name: /^Translation into/ })
const drawer = (page: Page, name = "Edit item in German") =>
  page.getByRole("dialog", { name })
const label = (page: Page) =>
  drawer(page).getByRole("textbox", { name: "Label", exact: true })
const visitors = (page: Page) => drawer(page).getByRole("table").getByRole("row")
const done = (page: Page) => drawer(page).getByRole("button", { name: "Done" })
const progress = (page: Page) => form(page).locator(".sfs-settings-progress")

test("labels and links are translated, beside their originals", async ({
  page,
  get,
  post,
  makeMenu,
  makeCollection,
  setLanguages,
}) => {
  await setLanguages(DE, LV)
  const linen = await makeCollection("Linen")
  const { entry: about } = await post(ENTRIES, {
    type: "page",
    title: "About",
    slug: "about",
  })
  await post(`${ENTRIES}/${about.id}`, {
    revision: 1,
    title: "About",
    slug: "about",
    translations: {
      [DE]: { title: { value: "Über uns" }, slug: "ueber-uns" },
      [LV]: { is_enabled: false },
    },
  })
  await post(`${ENTRIES}/${about.id}/publish`, { revision: 2 })
  const id = await makeMenu("Main menu", {
    items: [
      item("Shop"),
      item("", `collection:${linen}`, 1),
      item("", `page:${about.id}`),
      item("Jobs", "/jobs", 1),
    ],
  })
  await openAdmin(page, `${PATH}/${id}`)
  await expect(names(page)).toHaveText(["Shop", "Linen", "About", "Jobs"])

  // It is on in German, and off in Latvian.
  await choose(page, /^Latvian/)
  await expect(row(page, "About")).toContainText("Hidden: switched off in Latvian")
  await expect(row(page, "Jobs")).toContainText("Hidden with About")
  await choose(page, /^German/)
  await expect(names(page)).toHaveText(["Shop", "Linen", "Über uns", "Jobs"])
  await expect(row(page, "Über uns")).toContainText("/ueber-uns")
  await expect(form(page)).not.toContainText("Hidden")

  // What only the original has is not here, and it says so.
  await expect(translation(page)).toContainText("0 of 2 texts translated")
  await expect(translation(page)).toContainText(
    "The items are the same in every language, so add, move or remove them in the original."
  )
  for (const name of ["Add item", "Move Shop", "Shop actions"]) {
    await expect(button(page, name)).toHaveCount(0)
  }

  await button(page, "Next missing").click()
  await expect(label(page)).toBeFocused()
  // A heading has no link in any language.
  await expect(drawer(page)).not.toContainText("Link")
  await expect(visitors(page)).toHaveText(["EnglishShop", "GermanShop", "LatvianShop"])
  await label(page).fill("Laden")
  await expect(visitors(page).nth(1)).toHaveText("GermanLaden")
  await done(page).click()
  await expect(button(page, "Edit Laden")).toBeFocused()
  await button(page, "Next missing").click()
  await expect(drawer(page)).toContainText("English: Jobs")
  await drawer(page).getByRole("button", { name: "Change Link" }).click()
  await page.keyboard.type("/stellen")
  await label(page).fill("Stellen")
  await page.keyboard.press("Escape")
  await expect(translation(page)).toContainText("2 of 2 texts translated")
  await expect(row(page, "Stellen")).toContainText("/stellen")

  // A target of its own, with the name that it has.
  await button(page, "Edit Über uns").click()
  await expect(drawer(page)).toContainText("Leave empty to use its own name")
  await drawer(page).getByRole("button", { name: "Change Link" }).click()
  await drawer(page).getByRole("button", { name: "Choose a page or product: Link" }).click()
  const choice = page.getByRole("dialog", { name: "Choose a link" })
  await choice.getByRole("combobox", { name: "Links to" }).click()
  await page.getByRole("option", { name: "Collection", exact: true }).click()
  await choice.getByRole("button", { name: /^Collection: / }).click()
  await page
    .getByRole("dialog", { name: "Collection", exact: true })
    .getByRole("button", { name: "Linen", exact: true })
    .click()
  await choice.getByRole("button", { name: "Save", exact: true }).click()
  await expect(choice).toBeHidden()
  await expect(visitors(page)).toHaveText(["EnglishAbout", "GermanLinen", "LatvianAbout"])
  await done(page).click()
  await expect(names(page)).toHaveText(["Laden", "Linen", "Linen", "Stellen"])
  await expect(progress(page)).toHaveText("Saved")

  const { items } = (await get(`${ENTRIES}/${id}`)).entry.draft.fields
  expect(items.map(({ translations }) => translations[DE])).toEqual([
    { label: { value: "Laden", original: "Shop" } },
    undefined,
    { link: { value: `collection:${linen}`, original: `page:${about.id}` } },
    {
      label: { value: "Stellen", original: "Jobs" },
      link: { value: "/stellen", original: "/jobs" },
    },
  ])

  // An undo leads to the language and to the item.
  await choose(page, "Original")
  await page.keyboard.press("ControlOrMeta+z")
  await expect(selector(page)).toHaveText("German")
  await expect(names(page).nth(2)).toHaveText("Über uns")
  await expect(button(page, "Edit Über uns")).toBeFocused()

  // Another original makes a translation out of date.
  await choose(page, "Original")
  const original = drawer(page, "Edit item")
  await button(page, "Edit Shop").click()
  await original.getByLabel("Label").fill("Store")
  await original.getByRole("button", { name: "Save", exact: true }).click()
  // A heading is one in every language.
  await button(page, "Edit Jobs").click()
  await original.getByRole("combobox", { name: "Links to" }).click()
  await page.getByRole("option", { name: "Heading with no link" }).click()
  await original.getByRole("button", { name: "Save", exact: true }).click()
  await choose(page, /^German/)
  await expect(row(page, "Stellen")).toContainText("A heading with no link")
  await expect(row(page, "Laden")).toContainText("1 out of date")
  await button(page, "Edit Laden").click()
  await expect(drawer(page)).toContainText("English: Store (was “Shop”)")
  await drawer(page).getByRole("button", { name: "Still correct: Label" }).click()
  await expect(label(page)).toBeFocused()
  await done(page).click()
  await expect(row(page, "Laden")).toContainText("Translated")

  await button(page, "Publish").click()
  await expect(summary(page)).toContainText("All 2 texts translated")
  await expect(summary(page)).toContainText(
    "A language that is off shows the original menu."
  )
  await summary(page).getByRole("switch", { name: "German" }).click()
  await publishSummary(page)
  await expect(liveMessage(page, "Main menu").first()).toBeVisible()
  await expect(translation(page)).toContainText(
    "The menu is off in German, so visitors see the original one there."
  )
})

test("a link of a language that cannot be reached leaves the original's", async ({
  page,
  post,
  makeMenu,
  setLanguages,
}) => {
  await setLanguages(DE)
  const make = async (title: string, slug: string) =>
    (await post(ENTRIES, { type: "page", title, slug })).entry.id
  const live = await make("About", "about")
  await post(`${ENTRIES}/${live}/publish`, { revision: 1 })
  const later = await make("Later", "later")
  const to = (link: string) => ({
    translations: { [DE]: { link: { value: link } } },
  })
  const id = await makeMenu("Main menu", {
    items: [
      { ...item("", `page:${live}`), ...to(`page:${later}`) },
      item("Below", "/below", 1),
      // The typed address gives it no name.
      { ...item("", `page:${later}`), ...to("/spaeter") },
    ],
  })
  await openAdmin(page, `${PATH}/${id}`)
  await expect(row(page, "Later")).toContainText("Hidden: page isn’t published")
  await choose(page, /^German/)
  await expect(row(page, "About")).toContainText("/about")
  await expect(row(page, "About")).not.toContainText("Hidden")
  await expect(row(page, "Below")).not.toContainText("Hidden")
  await expect(row(page, "Later")).toContainText("Hidden: page isn’t published")
})

test("a text that was changed in Medusa has its choice in its item", async ({
  page,
  get,
  post,
  sql,
  makeMenu,
  setLanguages,
}) => {
  await setLanguages(DE)
  const id = await makeMenu("Main menu", {
    items: [item("Shop", "/shop", 0, "Laden"), item("Jobs", "/jobs", 0, "Stellen")],
    isLive: true,
  })
  const [{ id: reference_id }] = await sql(
    `select id from storefront_studio_menu_item where entry_id = $1 and label = 'Jobs'`,
    [id]
  )
  const { translations } = await get(
    `/admin/translations?reference_id=${reference_id}&locale_code=${DE}`
  )
  await post("/admin/translations/batch", {
    update: [{ id: translations[0].id, translations: { label: "Karriere" } }],
  })
  await openAdmin(page, `${PATH}/${id}`)
  await expect(form(page)).toContainText(
    "1 text was changed in Medusa’s translation screen (German)."
  )
  // It stops a publish, and that leads to it.
  await button(page, "Add item").click()
  const added = page.getByRole("dialog", { name: "Add item" })
  await added.getByRole("combobox", { name: "Links to" }).click()
  await page.getByRole("option", { name: "Heading with no link" }).click()
  await added.getByLabel("Label").fill("New")
  await page.keyboard.press("Enter")
  await button(page, "Publish").click()
  await publishSummary(page)
  await form(page)
    .getByRole("region", { name: "Fix 1 thing to publish" })
    .getByRole("listitem")
    .getByRole("button")
    .click()
  await expect(drawer(page)).toContainText("Two versions")
  await expect(
    drawer(page).getByRole("button", { name: "Keep the draft: Label" })
  ).toBeFocused()
  await drawer(page).getByRole("button", { name: "Use the live text: Label" }).click()
  await expect(label(page)).toHaveValue("Karriere")
  await done(page).click()
  await expect(names(page)).toHaveText(["Laden", "Karriere", "New"])
  await button(page, "Publish").click()
  await publishSummary(page)
  await expect(liveMessage(page, "Main menu").first()).toBeVisible()
})

test("a version says what is different, and becomes the draft again", async ({
  page,
  get,
  post,
  makeMenu,
}) => {
  const id = await makeMenu("Main menu", {
    items: [item("Shop"), item("Jobs", "/jobs", 1)],
    isLive: true,
  })
  const path = `${ENTRIES}/${id}`
  const { draft } = (await get(path)).entry
  const [shop, jobs] = draft.fields.items
  await post(path, {
    revision: draft.revision,
    title: "Main menu",
    fields: {
      items: [
        { ...jobs, fields: { ...jobs.fields, label: "Careers", depth: 0 } },
        shop,
      ],
    },
  })
  await openAdmin(page, `${PATH}/${id}`)
  await expect(names(page)).toHaveText(["Careers", "Shop"])
  const openHistory = async () => {
    await button(page, "Menu actions").click()
    await page.getByRole("menuitem", { name: "History" }).click()
  }
  const history = page.getByRole("dialog", { name: "History" })
  await openHistory()
  await expect(history.locator(".sfs-version-row")).toHaveCount(2)
  await page.keyboard.press("Escape")
  await expect(button(page, "Menu actions")).toBeFocused()

  await openHistory()
  await history.locator(".sfs-version-row").nth(1).click()
  await expect(
    history
      .getByRole("region", { name: "What restoring it changes in your draft" })
      .getByRole("listitem")
  ).toHaveText([/Label.*Jobs$/, /Order changed$/])
  await history.getByRole("button", { name: "Restore as draft" }).click()
  await expect(prompt(page)).toContainText("The live menu doesn’t change.")
  await prompt(page).getByRole("button", { name: "Replace draft" }).click()
  await expect(history).toHaveCount(0)
  await expect(names(page)).toHaveText(["Shop", "Jobs"])
  await expect(row(page, "Jobs")).toHaveAttribute("aria-level", "2")
  await expect(button(page, "Menu actions")).toBeFocused()
})

test.describe("on a phone", () => {
  test.use({ viewport: PHONE, hasTouch: true })

  test("a language fits, and a finger can hit all of it", async ({
    page,
    makeMenu,
    setLanguages,
  }) => {
    await setLanguages(DE)
    const LONG = "A label that is much too long for the screen of a phone"
    const id = await makeMenu("Main menu", {
      items: [item(LONG, `/${"long".repeat(20)}`), item("Shop", "/shop", 1)],
    })
    await openAdmin(page, `${PATH}/${id}`)
    await selector(page).tap()
    await page.getByRole("option", { name: /^German/ }).tap()
    await expect(row(page, LONG)).toContainText("1 missing")
    expect(await tooWide(page, ".sfs-menu-editor")).toEqual([])
    for (const target of [selector(page), button(page, `Edit ${LONG}`)]) {
      expect(await tapHeight(target)).toBeGreaterThanOrEqual(44)
    }
    await button(page, `Edit ${LONG}`).tap()
    await expect.poll(() => tooWide(page, "[role=dialog]")).toEqual([])
    expect(await tapHeight(done(page))).toBeGreaterThanOrEqual(44)
  })
})
