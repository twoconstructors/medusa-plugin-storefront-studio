import type { Page } from "@playwright/test"
import {
  addUser,
  answerOf,
  button,
  changesDialog,
  editor,
  ENTRIES,
  PATH,
  tapHeight,
  toggle,
} from "./editor"
import { hero } from "./preview"
import {
  expect,
  openAdmin,
  PHONE,
  setLocales,
  test as base,
} from "./test"

const DE = "de-DE"
const LV = "lv-LV"
const LANGUAGES = "**/admin/content/languages"

const test = base.extend<{
  /** Creates a page with these blocks, opens it, and gives back its id. */
  open: (...blocks: object[]) => Promise<string>
  /** Gives back the blocks that are stored, once all is saved. */
  stored: (id: string) => Promise<any[]>
}>({
  open: async ({ page, post }, use) => {
    await use(async (...blocks) => {
      const { entry } = await post(ENTRIES, {
        type: "page",
        title: "About us",
        slug: "about-us",
        blocks,
      })
      await openAdmin(page, `${PATH}/${entry.id}`)
      return entry.id
    })
  },
  stored: async ({ page, get }, use) => {
    await use(async (id) => {
      await expect(page.locator(".sfs-editor-progress")).toHaveText("Saved")
      return (await get(`${ENTRIES}/${id}`)).entry.draft.blocks
    })
  },
})

const menu = (page: Page, name: string) => button(page, `${name} actions`)
const action = (page: Page) =>
  page.getByRole("menuitem", { name: "Show in languages" })
const list = (page: Page) => page.getByRole("menu", { name: "Show in languages" })
const ticks = (page: Page) => list(page).getByRole("menuitemcheckbox")
const tick = (page: Page, name: string) =>
  list(page).getByRole("menuitemcheckbox", { name, exact: true })
/**
 * What the bars say, from top to bottom. Not by their role: what is below an open
 * menu has none.
 */
const rows = (page: Page) => page.locator(".sfs-editor .sfs-block-name")
const headings = (page: Page) =>
  editor(page).frameLocator("iframe").getByRole("heading")
const selector = (page: Page) =>
  editor(page).getByRole("combobox", { name: "Language" })
const option = (page: Page, name: string | RegExp) =>
  page.getByRole("option", { name })

async function openList(page: Page, block: string) {
  await menu(page, block).click()
  await action(page).click()
  await expect(list(page)).toBeVisible()
}

/** Closes the list and the menu that it is in. */
async function closeList(page: Page, block: string) {
  await page.keyboard.press("Escape")
  await expect(page.getByRole("menu")).toHaveCount(0)
  await expect(menu(page, block)).toBeFocused()
}

async function chooseLanguage(page: Page, name: string | RegExp) {
  await selector(page).click()
  await option(page, name).click()
}

test.describe("with other languages", () => {
  test.beforeEach(({ get, post }) => setLocales(get, post, DE, LV))
  test.afterEach(({ get, post }) => setLocales(get, post))

  test("a block is shown in one language, only in the original, and in all again", async ({
    page,
    open,
    stored,
  }) => {
    const id = await open(hero("Visit us"), hero("Hello"))
    await expect(rows(page)).toHaveText([/^Hero\s*Visit us$/, /^Hero\s*Hello$/])

    await openList(page, "Hero: Visit us")
    await expect(list(page)).toContainText("Show this block in")
    await expect(list(page)).toContainText("Other blocks stay in every language.")
    await expect(ticks(page)).toHaveText(["English", "German", "Latvian"])
    for (const name of ["English", "German", "Latvian"]) {
      await expect(tick(page, name)).toBeChecked()
    }

    // It stays open for the next one, and the row follows at once.
    await tick(page, "English").click()
    await expect(rows(page).first()).toHaveText(
      /Visit us, shown in German and Latvian only$/
    )
    await tick(page, "German").click()
    await expect(rows(page).first()).toHaveText(/Visit us, shown in Latvian only$/)

    // The last one says why it stays.
    await expect(tick(page, "Latvian")).toBeDisabled()
    await expect(tick(page, "Latvian")).toHaveAccessibleDescription(
      "Keep at least one language."
    )
    await tick(page, "Latvian").click({ force: true })
    await expect(tick(page, "Latvian")).toBeChecked()
    await closeList(page, "Hero: Visit us")
    expect((await stored(id)).map(({ locales }) => locales)).toEqual([[LV], null])

    // An open block says it too.
    await toggle(page, "Hero: Visit us").click()
    await expect(rows(page).first()).toHaveText(/^Hero\s*Shown in Latvian only$/)
    await toggle(page, "Hero: Visit us").click()

    await openList(page, "Hero: Visit us")
    await tick(page, "English").click()
    await expect(tick(page, "Latvian")).toBeEnabled()
    await tick(page, "Latvian").click()
    await expect(rows(page).first()).toHaveText(/Visit us, shown in English only$/)
    await expect(tick(page, "English")).toBeDisabled()
    expect((await stored(id))[0].locales).toEqual(["original"])

    await tick(page, "German").click()
    await tick(page, "Latvian").click()
    await expect(rows(page).first()).toHaveText(/^Hero\s*Visit us$/)
    // So that a language which the store adds later shows it too.
    expect((await stored(id))[0].locales).toBeNull()
  })

  test("the preview and the counts follow in each language", async ({
    page,
    open,
    stored,
  }) => {
    const id = await open(
      {
        ...hero("Hello", { text: "Come in" }),
        translations: { [DE]: { heading: { value: "Hallo" } } },
      },
      hero("Second")
    )
    await expect(headings(page)).toHaveText(["Hello", "Second"])
    await selector(page).click()
    await expect(option(page, /^German/)).toHaveText(/3 missing$/)
    await expect(option(page, /^Latvian/)).toHaveText(/4 missing$/)
    await page.keyboard.press("Escape")

    await openList(page, "Hero: Hello")
    await tick(page, "German").click()
    await closeList(page, "Hero: Hello")
    await selector(page).click()
    await expect(option(page, /^German/)).toHaveText(/2 missing$/)
    await expect(option(page, /^Latvian/)).toHaveText(/4 missing$/)
    await option(page, /^German/).click()
    await expect(headings(page)).toHaveText(["Second"])
    const row = editor(page).getByRole("listitem").first()
    await expect(row).toContainText("Not shown in German")
    await expect(row).not.toContainText("only")
    // Blocks are set up in the original.
    await expect(
      editor(page).getByRole("button", { name: /actions$/ })
    ).toHaveCount(0)

    await chooseLanguage(page, /^Original/)
    await expect(headings(page)).toHaveText(["Hello", "Second"])
    await openList(page, "Hero: Hello")
    await tick(page, "German").click()
    await tick(page, "English").click()
    await closeList(page, "Hero: Hello")
    await expect(headings(page)).toHaveText(["Second"])
    await chooseLanguage(page, /^German/)
    // Its translation was only hidden.
    await expect(headings(page)).toHaveText(["Hallo", "Second"])
    const [first] = await stored(id)
    expect(first.locales).toEqual([DE, LV])
    expect(first.translations[DE].heading.value).toBe("Hallo")
  })

  test("a duplicate has the same languages", async ({ page, open, stored }) => {
    const id = await open(hero("Hello"))
    await openList(page, "Hero: Hello")
    await tick(page, "English").click()
    await closeList(page, "Hero: Hello")
    await menu(page, "Hero: Hello").click()
    await page.getByRole("menuitem", { name: "Duplicate" }).click()
    const text = /Hello, shown in German and Latvian only$/
    await expect(rows(page)).toHaveText([text, text])
    expect((await stored(id)).map(({ locales }) => locales)).toEqual([
      [DE, LV],
      [DE, LV],
    ])
  })

  test("a language that the store has removed stays until all are ticked", async ({
    page,
    open,
    stored,
  }) => {
    const id = await open(
      { ...hero("Hello"), locales: ["fr-FR", "original"] },
      { ...hero("Nowhere"), locales: ["fr-FR"] }
    )
    await expect(rows(page)).toHaveText([
      /Hello, shown in English only$/,
      /Nowhere, not shown in any language$/,
    ])
    await openList(page, "Hero: Hello")
    await expect(ticks(page)).toHaveText([/^English/, "German", "Latvian"])
    await expect(list(page)).toContainText(
      "Also kept: fr-FR, which this store no longer has."
    )
    // It is no reason to take the last tick away.
    await expect(tick(page, "English")).toBeDisabled()
    await tick(page, "German").click()
    await expect(rows(page).first()).toHaveText(
      /shown in English and German only$/
    )
    expect((await stored(id))[0].locales).toEqual(["original", DE, "fr-FR"])
    await tick(page, "Latvian").click()
    await expect(list(page)).not.toContainText("fr-FR")
    await closeList(page, "Hero: Hello")
    const [first, second] = await stored(id)
    expect(first.locales).toBeNull()
    expect(second.locales).toEqual(["fr-FR"])
  })

  test("the keyboard opens the list, ticks and closes it", async ({
    page,
    open,
    stored,
  }) => {
    const id = await open(hero("Hello"))
    await menu(page, "Hero: Hello").focus()
    await page.keyboard.press("Enter")
    await expect(page.getByRole("menuitem", { name: "Duplicate" })).toBeFocused()
    // The only block cannot be moved.
    await page.keyboard.press("ArrowDown")
    await expect(action(page)).toBeFocused()
    await page.keyboard.press("ArrowRight")
    await expect(tick(page, "English")).toBeFocused()
    await page.keyboard.press("Space")
    await expect(tick(page, "English")).not.toBeChecked()
    await expect(tick(page, "English")).toBeFocused()
    await page.keyboard.press("ArrowDown")
    await expect(tick(page, "German")).toBeFocused()
    await page.keyboard.press("Enter")
    await expect(tick(page, "German")).not.toBeChecked()

    // The keyboard gets to the last one, which says why it stays.
    await page.keyboard.press("ArrowDown")
    await expect(tick(page, "Latvian")).toBeFocused()
    await page.keyboard.press("Space")
    await expect(tick(page, "Latvian")).toBeChecked()

    await page.keyboard.press("ArrowLeft")
    await expect(list(page)).toHaveCount(0)
    await expect(action(page)).toBeFocused()
    await closeList(page, "Hero: Hello")
    expect((await stored(id))[0].locales).toEqual([LV])
  })

  test("the list of changes that are not saved names it", async ({
    page,
    request,
    open,
  }) => {
    const id = await open(hero("Hello"), {
      type: "call_to_action",
      locales: [LV],
      fields: { heading: "Visit" },
    })
    await expect(rows(page)).toHaveCount(2)
    await answerOf(
      request.post(`${ENTRIES}/${id}`, {
        data: { revision: 1, title: "Someone else’s", slug: "about-us" },
        headers: await addUser(request, "Jane", "Doe"),
      })
    )
    await openList(page, "Hero: Hello")
    await tick(page, "German").click()
    const dialog = changesDialog(page)
    await expect(dialog.getByRole("listitem")).toHaveText([
      /^Hero, Languages\s*Shown in English and Latvian only$/,
    ])
  })

  test("a block whose type is gone cannot be limited", async ({
    page,
    post,
    sql,
  }) => {
    const { entry } = await post(ENTRIES, {
      type: "page",
      blocks: [{ ...hero("Hello"), locales: [LV] }],
    })
    await sql(
      `update storefront_studio_entry_version
       set content = jsonb_set(content::jsonb, '{blocks,0,type}', '"carousel"')
       where entry_id = $1`,
      [entry.id]
    )
    await openAdmin(page, `${PATH}/${entry.id}`)
    await expect(rows(page)).toHaveText(
      /^Carousel\s*No longer in this store, shown in Latvian only$/
    )
    await menu(page, "Carousel").click()
    await expect(action(page)).toBeDisabled()
    await expect(action(page)).toContainText(
      "This store no longer has this kind of block."
    )
  })

  test("without the store's languages, the menu says why", async ({
    page,
    open,
  }) => {
    await page.route(LANGUAGES, (route) => route.abort())
    await open({ ...hero("Hello"), locales: ["original", LV] })
    // The dashboard tries a few times by itself first.
    await expect(button(page, "Load languages")).toBeVisible({ timeout: 20_000 })
    await expect(rows(page)).toHaveText(
      /Hello, shown in the original and lv-LV only$/
    )
    await menu(page, "Hero: Hello").click()
    await expect(action(page)).toBeDisabled()
    await expect(action(page)).toContainText("The languages could not be loaded.")
    await page.keyboard.press("Escape")

    await page.unroute(LANGUAGES)
    await button(page, "Load languages").click()
    await openList(page, "Hero: Hello")
    await expect(tick(page, "German")).not.toBeChecked()
  })

  test("on a phone, it can be done with a finger", async ({
    page,
    open,
    stored,
  }) => {
    await page.setViewportSize(PHONE)
    const id = await open(
      hero("A heading that is much too long for the width of any phone")
    )
    const name = "Hero: A heading that is much too long for the width of any phone"
    await openList(page, name)
    await expect(async () => {
      const box = (await list(page).boundingBox())!
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width)
    }).toPass({ timeout: 5_000 })
    expect(await tapHeight(tick(page, "German"))).toBeGreaterThanOrEqual(44)
    await tick(page, "German").click()
    await tick(page, "English").click()
    await closeList(page, name)
    expect((await stored(id))[0].locales).toEqual([LV])

    // The text is cut off, and not where the block is shown.
    const shown = rows(page).getByText("shown in Latvian only", { exact: true })
    expect(
      await shown.evaluate(
        ({ scrollWidth, clientWidth }) => scrollWidth <= clientWidth
      )
    ).toBe(true)
  })
})

test("a store without other languages has nothing to choose, unless a block is hidden", async ({
  page,
  open,
  stored,
}) => {
  const answered = page.waitForResponse(LANGUAGES)
  const id = await open(
    { ...hero("Hello"), locales: ["original", DE] },
    { ...hero("Left over"), locales: [DE] }
  )
  await answered
  await expect(rows(page)).toHaveText([
    /^Hero\s*Hello$/,
    /Left over, not shown in any language$/,
  ])
  await menu(page, "Hero: Hello").click()
  await expect(page.getByRole("menuitem", { name: "Duplicate" })).toBeVisible()
  await expect(action(page)).toHaveCount(0)
  await page.keyboard.press("Escape")

  await openList(page, "Hero: Left over")
  await tick(page, "English").click()
  await expect(rows(page).last()).toHaveText(/^Hero\s*Left over$/)
  expect((await stored(id))[1].locales).toBeNull()
})
