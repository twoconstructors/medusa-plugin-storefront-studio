/** Undoing and redoing, in every part of the page editor. */
import type { Page } from "@playwright/test"
import {
  addUser,
  answerOf,
  button,
  changesDialog,
  editor,
  ENTRIES,
  expectLive,
  field,
  holdChanges,
  loseNextAnswer,
  PATH,
  prompt,
  publishPage,
  questionTitle,
  questionTitles,
  richText,
  richTextBox,
  tab,
  toggle,
  watchChanges,
} from "./editor"
import { hero, setStorefronts } from "./preview"
import {
  chosenProducts,
  editProducts,
  pickerAction,
  productPicker,
  productSearch,
  productTick,
  test as base,
} from "./products"
import { expect, openAdmin, PHONE, setLocales } from "./test"

const DE = "de-DE"
/** Longer than a pause in typing that makes another change. */
const PAUSE = 1_200

const test = base.extend<{
  /** Creates a page with these blocks, opens it, and gives back its id. */
  open: (...blocks: object[]) => Promise<string>
  /** Gives back the draft that is stored, once all is saved. */
  stored: (id: string) => Promise<any>
}>({
  open: async ({ page, post }, use) => {
    await use(async (...blocks) => {
      const { entry } = await post(ENTRIES, {
        type: "page",
        title: "About",
        slug: "about",
        blocks,
      })
      await openAdmin(page, `${PATH}/${entry.id}`)
      await expect(field(page, "Title")).toBeVisible()
      return entry.id
    })
  },
  stored: async ({ page, get }, use) => {
    await use(async (id) => {
      await expect(progress(page)).toHaveText("Saved")
      return (await get(`${ENTRIES}/${id}`)).entry.draft
    })
  },
})

const undo = (page: Page) => button(page, "Undo")
const redo = (page: Page) => button(page, "Redo")
const pressUndo = (page: Page) => page.keyboard.press("ControlOrMeta+z")
const pressRedo = (page: Page) => page.keyboard.press("ControlOrMeta+Shift+z")
const progress = (page: Page) => page.locator(".sfs-editor-progress")
/** What a screen reader is told. */
const message = (page: Page) =>
  page.locator(".sfs-editor [aria-live] > p", { hasText: /^(Un|Re)done/ })
/** What the bars of the blocks say, from top to bottom. */
const rows = (page: Page) => page.locator(".sfs-editor .sfs-block-name")
const menu = (page: Page, name: string) => button(page, `${name} actions`)

async function choose(page: Page, thing: string, action: string) {
  await menu(page, thing).click()
  await page.getByRole("menuitem", { name: action }).click()
}

async function chooseLanguage(page: Page, name: RegExp) {
  await editor(page).getByRole("combobox", { name: "Language" }).click()
  await page.getByRole("option", { name }).click()
}

const faq = (...questions: string[]) => ({
  type: "faq",
  fields: {
    heading: "Help",
    questions: questions.map((question) => ({ fields: { question } })),
  },
})

test("typing is undone and redone, with the keys and with the buttons", async ({
  page,
  open,
  stored,
}) => {
  const id = await open(hero("One"))
  await expect(undo(page)).toBeDisabled()
  await expect(redo(page)).toBeDisabled()
  await undo(page).hover()
  await expect(page.getByRole("tooltip")).toHaveText("There is nothing to undo.")

  // The address follows the title, and goes back with it.
  const title = field(page, "Title")
  const address = field(page, "Address")
  await title.press("End")
  await title.pressSequentially(" us")
  await expect(address).toHaveValue("/about-us")
  await page.waitForTimeout(PAUSE)
  await title.pressSequentially(" all")
  await expect(address).toHaveValue("/about-us-all")
  expect(await stored(id)).toMatchObject({ slug: "about-us-all" })

  await toggle(page, "Hero: One").click()
  await field(page, "Heading").fill("Two")
  await toggle(page, "Hero: Two").click()

  // The block is open again, and has the focus where it happened.
  await pressUndo(page)
  await expect(field(page, "Heading")).toBeFocused()
  await expect(field(page, "Heading")).toHaveValue("One")
  await expect(message(page)).toHaveText("Undone. Hero, Heading")
  await pressUndo(page)
  await expect(title).toBeFocused()
  await expect(title).toHaveValue("About us")
  await expect(address).toHaveValue("/about-us")
  await expect(message(page)).toHaveText("Undone. Title; Address")
  await undo(page).click()
  await expect(title).toHaveValue("About")
  await expect(title).toBeFocused()
  await expect(undo(page)).toBeDisabled()
  // Not the browser's own either.
  await pressUndo(page)
  await expect(title).toHaveValue("About")
  expect(await stored(id)).toMatchObject({ title: "About", slug: "about" })

  await redo(page).click()
  await expect(title).toHaveValue("About us")
  await page.keyboard.press("Control+y")
  await expect(title).toHaveValue("About us all")
  await pressRedo(page)
  await expect(field(page, "Heading")).toHaveValue("Two")
  await expect(message(page)).toHaveText("Redone. Hero, Heading")
  await expect(redo(page)).toBeDisabled()

  // Another change is the end of what could be redone, and the address follows on.
  await pressUndo(page)
  await pressUndo(page)
  await title.press("End")
  await title.pressSequentially("!")
  await expect(redo(page)).toBeDisabled()
  await expect(address).toHaveValue("/about-us")
  expect(await stored(id)).toMatchObject({ title: "About us!" })
})

test("a text with formatting goes back like any other field", async ({
  page,
  open,
  stored,
}) => {
  const id = await open({
    type: "rich_text",
    fields: { content: richText("Hello") },
  })
  await toggle(page, "Rich text: Hello").click()
  const box = richTextBox(page)
  await box.click()
  await page.keyboard.press("End")
  // Without a pause: only what is typed goes together.
  await page.keyboard.type(" there")
  await page.keyboard.press("ControlOrMeta+a")
  await button(page, "Bold").click()
  await expect(box.locator("strong")).toHaveText("Hello there")
  await field(page, "Title").fill("Us")

  await pressUndo(page)
  await expect(field(page, "Title")).toBeFocused()
  await pressUndo(page)
  await expect(box).toBeFocused()
  await expect(box.locator("strong")).toHaveCount(0)
  await expect(box).toHaveText("Hello there")
  await pressUndo(page)
  await expect(box).toHaveText("Hello")
  // Not Tiptap's own, which would go on, or take back what was undone.
  await pressUndo(page)
  await expect(box).toHaveText("Hello")
  expect((await stored(id)).blocks[0].fields.content).toBe(richText("Hello"))

  await pressRedo(page)
  await expect(box).toHaveText("Hello there")
  await page.keyboard.type("!")
  await expect(box).toHaveText("Hello there!")
  await expect(redo(page)).toBeDisabled()
})

test("each formatting of a text is a change of its own", async ({
  page,
  open,
}) => {
  await open({ type: "rich_text", fields: { content: richText("Hello") } })
  await toggle(page, "Rich text: Hello").click()
  const box = richTextBox(page)
  await box.click()
  await page.keyboard.press("End")
  await page.keyboard.type(" you")
  // Those that change no text: a button, the keys, and the form of a link.
  await button(page, "H2 heading").click()
  await page.keyboard.press("ControlOrMeta+a")
  await page.keyboard.press("ControlOrMeta+i")
  await button(page, "Link").click()
  const form = page.getByRole("dialog", { name: "Link" })
  await form.getByRole("textbox").fill("/help")
  await form.getByRole("textbox").press("Enter")
  await expect(box.locator("h2 a")).toHaveText("Hello you")
  // And one that adds something, right before what is typed.
  await page.keyboard.press("End")
  await button(page, "Line break").click()
  await page.keyboard.type("Bye")
  await expect(box.locator("h2")).toContainText("Bye")

  await pressUndo(page)
  await expect(box).not.toContainText("Bye")
  await expect(box.locator("h2 br:not(.ProseMirror-trailingBreak)")).toHaveCount(1)
  await pressUndo(page)
  await expect(box.locator("h2 br:not(.ProseMirror-trailingBreak)")).toHaveCount(0)
  await expect(box.locator("h2 a")).toHaveText("Hello you")
  await pressUndo(page)
  await expect(box.locator("a")).toHaveCount(0)
  await expect(box.locator("h2 em")).toHaveText("Hello you")
  await pressUndo(page)
  await expect(box.locator("em")).toHaveCount(0)
  await expect(box.locator("h2")).toHaveText("Hello you")
  await pressUndo(page)
  await expect(box.locator("h2")).toHaveCount(0)
  await expect(box).toHaveText("Hello you")
  await pressUndo(page)
  await expect(box).toHaveText("Hello")
  await expect(undo(page)).toBeDisabled()
})

test("blocks go back to their place, and one that was removed after its save", async ({
  page,
  open,
  stored,
}) => {
  const id = await open(hero("One"), hero("Two"), hero("Three"))
  const before = (await stored(id)).blocks
  await choose(page, "Hero: One", "Move down")
  await choose(page, "Hero: Three", "Duplicate")
  await expect(rows(page)).toHaveText([/Two/, /One/, /Three/, /Three/])
  await choose(page, "Hero: One", "Remove")
  await expect(prompt(page)).toContainText("Hero: One is removed from the page")
  await expect(prompt(page)).not.toContainText("undone")
  await prompt(page).getByRole("button", { name: "Remove" }).click()
  await expect(rows(page)).toHaveText([/Two/, /Three/, /Three/])
  expect((await stored(id)).blocks).toHaveLength(3)

  await pressUndo(page)
  await expect(rows(page)).toHaveText([/Two/, /One/, /Three/, /Three/])
  await expect(toggle(page, "Hero: One")).toBeFocused()
  await expect(message(page)).toHaveText("Undone. Hero (One): Added")
  const again = (await stored(id)).blocks
  expect(again[1]).toEqual(before[0])

  await pressUndo(page)
  await expect(rows(page)).toHaveText([/Two/, /One/, /Three/])
  await expect(toggle(page, "Hero: Three")).toBeFocused()
  await pressUndo(page)
  await expect(rows(page)).toHaveText([/One/, /Two/, /Three/])
  await expect(toggle(page, "Hero: One")).toBeFocused()
  await expect(message(page)).toHaveText("Undone. Order of the blocks: Changed")
  expect((await stored(id)).blocks).toEqual(before)

  // One that was never there leads to what comes after it, or to what adds one.
  await button(page, "Add block").click()
  const drawer = page.getByRole("dialog", { name: "Add a block" })
  await drawer.getByRole("button", { name: "FAQ" }).click()
  await expect(rows(page)).toHaveCount(4)
  await pressUndo(page)
  await expect(rows(page)).toHaveCount(3)
  await expect(toggle(page, "Hero: Three")).toBeFocused()
})

test("the items of a list and the products of a grid go back", async ({
  page,
  open,
  stored,
  makeProducts,
}) => {
  const [sheet, towel] = await makeProducts("Sheet", "Towel")
  const id = await open(faq("Why?", "How?"), {
    type: "product_grid",
    fields: { heading: "New", products: [sheet] },
  })
  const before = (await stored(id)).blocks
  await toggle(page, "FAQ: Help").click()
  await questionTitle(page, "Why?").click()
  await choose(page, "Question: Why?", "Move down")
  await expect(questionTitles(page)).toHaveText(["How?", "Why?"])
  await questionTitle(page, "Why?").click()
  await questionTitle(page, "How?").click()
  await button(page, "Remove Question: How?").click()
  await prompt(page).getByRole("button", { name: "Remove" }).click()
  await expect(questionTitles(page)).toHaveText(["Why?"])
  await toggle(page, "FAQ: Help").click()
  expect((await stored(id)).blocks[0].fields.questions).toHaveLength(1)

  await toggle(page, "Product grid: New").click()
  await editProducts(page).click()
  await productTick(page, "Towel").click()
  await pickerAction(page, "Save").click()
  await expect(productPicker(page)).toBeHidden()
  await expect(chosenProducts(page)).toHaveCount(2)
  expect((await stored(id)).blocks[1].fields.products).toEqual([sheet, towel])

  await pressUndo(page)
  await expect(chosenProducts(page)).toHaveCount(1)
  await expect(message(page)).toHaveText("Undone. Product grid, Chosen products")
  await pressUndo(page)
  await expect(questionTitles(page)).toHaveText(["How?", "Why?"])
  await expect(questionTitle(page, "How?")).toBeFocused()
  // It is as open as it was.
  await questionTitle(page, "How?").click()
  await pressUndo(page)
  await expect(questionTitles(page)).toHaveText(["Why?", "How?"])
  await expect(questionTitle(page, "Why?")).toBeFocused()
  expect((await stored(id)).blocks).toEqual(before)

  await questionTitle(page, "Why?").click()
  await field(page, "Question").fill("Why not?")
  await questionTitle(page, "Why not?").click()
  await toggle(page, "FAQ: Help").click()
  await pressUndo(page)
  await expect(field(page, "Question")).toBeFocused()
  await expect(field(page, "Question")).toHaveValue("Why?")
})

test("an undo opens the tab where it happened, also across a publish", async ({
  page,
  open,
  get,
  stored,
}) => {
  const id = await open(hero("One"))
  await tab(page, "Settings").click()
  await field(page, "Title").fill("Found")
  await editor(page).getByRole("switch").click()
  await tab(page, "Content").click()
  await field(page, "Title").fill("About us")
  await toggle(page, "Hero: One").click()
  await field(page, "Heading").fill("Two")
  await publishPage(page)
  await expectLive(page, "About us")

  await field(page, "Heading").press("ControlOrMeta+z")
  await expect(field(page, "Heading")).toHaveValue("One")
  await expect(editor(page).getByText("Unpublished changes", { exact: true })).toBeVisible()
  await pressUndo(page)
  await expect(field(page, "Title")).toHaveValue("About")
  await pressUndo(page)
  await expect(tab(page, "Settings")).toHaveAttribute("aria-selected", "true")
  await expect(editor(page).getByRole("switch")).toBeFocused()
  await expect(editor(page).getByRole("switch")).not.toBeChecked()
  await pressUndo(page)
  await expect(field(page, "Title")).toBeFocused()
  await expect(field(page, "Title")).toHaveValue("")
  await expect(undo(page)).toBeDisabled()
  expect(await stored(id)).toMatchObject({
    title: "About",
    fields: { seo_title: "", hide_from_search: false },
  })
  // It undoes the draft, and not what is live.
  expect((await get(`${ENTRIES}/${id}`)).entry.status).toBe("changed")
  for (let count = 0; count < 4; count++) {
    await pressRedo(page)
  }
  await expect(tab(page, "Content")).toHaveAttribute("aria-selected", "true")
  await expect(field(page, "Heading")).toHaveValue("Two")
  expect(await stored(id)).toMatchObject({
    title: "About us",
    fields: { seo_title: "Found", hide_from_search: true },
  })
})

test.describe("with another language", () => {
  test.beforeEach(({ get, post }) => setLocales(get, post, DE))
  test.afterEach(({ get, post }) => setLocales(get, post))

  test("an undo opens the language where it happened", async ({
    page,
    open,
    stored,
  }) => {
    const id = await open(hero("One"))
    await choose(page, "Hero: One", "Show in languages")
    await page.getByRole("menuitemcheckbox", { name: "German" }).click()
    await page.keyboard.press("Escape")
    await expect(page.getByRole("menu")).toHaveCount(0)
    await expect(rows(page)).toContainText("shown in English only")
    await chooseLanguage(page, /^German/)
    await toggle(page, "Hero: One").click()
    await field(page, "Heading").fill("Eins")
    await tab(page, "Settings").click()
    await editor(page).getByRole("switch", { name: "Show this page in German" }).click()
    await chooseLanguage(page, /^Original/)
    await tab(page, "Content").click()
    expect((await stored(id)).translations[DE].is_enabled).toBe(false)

    await field(page, "Title").press("ControlOrMeta+z")
    await expect(tab(page, "Settings")).toHaveAttribute("aria-selected", "true")
    const germanSwitch = editor(page).getByRole("switch", {
      name: "Show this page in German",
    })
    await expect(germanSwitch).toBeChecked()
    await expect(germanSwitch).toBeFocused()
    await pressUndo(page)
    await expect(
      editor(page).getByRole("combobox", { name: "Language" })
    ).toContainText("German")
    await expect(field(page, "Heading")).toBeFocused()
    await expect(field(page, "Heading")).toHaveValue("")
    await expect(message(page)).toHaveText(
      "Undone. Hero, Heading (German): Emptied"
    )
    await pressUndo(page)
    await expect(menu(page, "Hero: One")).toBeFocused()
    await expect(rows(page)).not.toContainText("only")
    const { blocks } = await stored(id)
    expect(blocks[0].locales).toBeNull()

    await pressRedo(page)
    await pressRedo(page)
    await expect(field(page, "Heading")).toHaveValue("Eins")
    expect((await stored(id)).blocks[0].translations[DE].heading).toEqual({
      value: "Eins",
      original: "One",
    })
  })

  test("a translation goes back, also when its text stays the same", async ({
    page,
    open,
    stored,
  }) => {
    const id = await open({
      type: "rich_text",
      fields: { content: richText("Hello") },
      translations: {
        [DE]: { content: { value: richText("Hallo"), original: richText("Hi") } },
      },
    })
    await chooseLanguage(page, /^German/)
    await toggle(page, "Rich text: Hallo").click()
    await button(page, "Still correct: Text").click()
    await expect(button(page, "Still correct: Text")).toHaveCount(0)
    const box = richTextBox(page)
    await expect(box).toBeFocused()
    await page.keyboard.press("End")
    await page.keyboard.type(" du")
    await page.keyboard.press("ControlOrMeta+a")
    await button(page, "Bold").click()
    await expect(box.locator("strong")).toHaveText("Hallo du")

    await pressUndo(page)
    await expect(box.locator("strong")).toHaveCount(0)
    await expect(box).toHaveText("Hallo du")
    await pressUndo(page)
    await expect(box).toHaveText("Hallo")
    await pressUndo(page)
    await expect(button(page, "Still correct: Text")).toBeVisible()
    await expect(message(page)).toHaveText(
      "Undone. Rich text, Text (German): Out of date again"
    )
    expect((await stored(id)).blocks[0].translations[DE].content.original).toBe(
      richText("Hi")
    )
    await pressRedo(page)
    await expect(message(page)).toHaveText(
      "Redone. Rich text, Text (German): Marked as still correct"
    )
  })
})

test("a block that is switched off cannot come back, which is asked first", async ({
  page,
  open,
  stored,
}) => {
  await page.route("**/admin/content/definitions", async (route) => {
    const answer = await route.fetch()
    const definitions = await answer.json()
    for (const block of definitions.block_types) {
      block.is_enabled = block.type !== "hero"
    }
    await route.fulfill({ response: answer, json: definitions })
  })
  const id = await open({ type: "hero", fields: {} }, faq("Why?"))
  await field(page, "Title").fill("Us")
  await expect(undo(page)).toBeEnabled()
  await choose(page, "Hero", "Move down")
  await expect(rows(page)).toHaveText([/^FAQ/, /^Hero/])
  await expect(menu(page, "Hero")).toBeFocused()
  await pressUndo(page)
  await expect(rows(page)).toHaveText([/^Hero/, /^FAQ/])
  await expect(field(page, "Title")).toHaveValue("Us")

  // Even though it is empty.
  await choose(page, "Hero", "Remove")
  await expect(prompt(page)).toContainText(
    "It can’t be undone, and neither can what you changed before it."
  )
  await prompt(page).getByRole("button", { name: "Cancel" }).click()
  await expect(undo(page)).toBeEnabled()
  await choose(page, "Hero", "Remove")
  await prompt(page).getByRole("button", { name: "Remove" }).click()
  await expect(rows(page)).toHaveText([/^FAQ/])
  await expect(undo(page)).toBeDisabled()
  await expect(redo(page)).toBeDisabled()
  expect((await stored(id)).blocks).toHaveLength(1)

  // The list goes on from here.
  await expect(toggle(page, "FAQ: Help")).toBeFocused()
  await choose(page, "FAQ: Help", "Remove")
  await prompt(page).getByRole("button", { name: "Remove" }).click()
  await expect(button(page, "Add block")).toBeFocused()
  await pressUndo(page)
  await expect(rows(page)).toHaveText([/^FAQ/])
  expect((await stored(id)).title).toBe("Us")
})

test("an undo during a save or after a lost answer keeps what comes later", async ({
  page,
  open,
  stored,
}) => {
  const id = await open()
  const changes = await holdChanges(page)
  const title = field(page, "Title")
  await button(page, "Add block").click()
  await page
    .getByRole("dialog", { name: "Add a block" })
    .getByRole("button", { name: "Hero" })
    .click()
  await expect.poll(() => changes.count()).toBe(1)
  await field(page, "Heading").fill("One")
  await pressUndo(page)
  await pressUndo(page)
  await expect(rows(page)).toHaveCount(0)
  await expect(button(page, "Add block")).toBeFocused()
  await title.fill("Later")
  await changes.letOneThrough()
  await changes.letOneThrough()
  await expect(progress(page)).toHaveText("Saved")
  await expect(title).toHaveValue("Later")
  expect(await stored(id)).toMatchObject({ title: "Later", blocks: [] })

  await page.unrouteAll({ behavior: "wait" })
  await loseNextAnswer(page)
  const sent = watchChanges(page)
  await page.waitForTimeout(PAUSE)
  await title.fill("Lost")
  await expect.poll(() => sent.length).toBe(1)
  await title.press("ControlOrMeta+z")
  await expect(title).toHaveValue("Later")
  expect(await stored(id)).toMatchObject({ title: "Later" })
  await expect(changesDialog(page)).toHaveCount(0)
})

test("someone else's draft has nothing to undo", async ({
  page,
  request,
  open,
  get,
}) => {
  const id = await open()
  await field(page, "Title").fill("Us")
  await expect(progress(page)).toHaveText("Saved")
  const headers = await addUser(request, "Bea", "Berg")
  const { entry } = await get(`${ENTRIES}/${id}`)
  await answerOf(
    request.post(`${ENTRIES}/${id}`, {
      data: { title: "Theirs", revision: entry.draft.revision },
      headers,
    })
  )
  await field(page, "Title").fill("Mine")
  await changesDialog(page).getByRole("button", { name: /^Load / }).click()
  await expect(field(page, "Title")).toHaveValue("Theirs")
  await expect(undo(page)).toBeDisabled()
  await expect(redo(page)).toBeDisabled()
  await field(page, "Title").press("ControlOrMeta+z")
  await expect(field(page, "Title")).toHaveValue("Theirs")
})

test("the keys leave dialogs alone, and the buttons need no storefront", async ({
  page,
  open,
  makeProducts,
}) => {
  await makeProducts("Sheet")
  await setStorefronts(page)
  await open({ type: "product_grid", fields: { heading: "New" } })
  await expect(
    editor(page).getByRole("heading", { name: "No preview yet" })
  ).toBeVisible()
  await field(page, "Title").fill("Us")
  await toggle(page, "Product grid: New").click()
  await button(page, "Choose products").click()
  await productSearch(page).pressSequentially("She")
  await pressUndo(page)
  // The browser's own, of that field only.
  await expect(productSearch(page)).not.toHaveValue("She")
  for (let count = 0; count < 4; count++) {
    await pressUndo(page)
  }
  await expect(productSearch(page)).toHaveValue("")
  await expect(productSearch(page)).toBeFocused()
  await productSearch(page).pressSequentially("Sh")
  await expect(productSearch(page)).toHaveValue("Sh")
  await page.keyboard.press("Escape")
  await expect(productPicker(page)).toBeHidden()
  await expect(field(page, "Title")).toHaveValue("Us")

  await undo(page).click()
  await expect(field(page, "Title")).toHaveValue("About")
  await expect(field(page, "Title")).toBeFocused()

  await page.setViewportSize(PHONE)
  await expect(undo(page)).toBeHidden()
  await expect(redo(page)).toBeHidden()
})
