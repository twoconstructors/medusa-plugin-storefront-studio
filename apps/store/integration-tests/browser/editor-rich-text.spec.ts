import type { Page } from "@playwright/test"
import {
  close,
  editor,
  ENTRIES,
  field,
  PATH,
  progress,
  watchChanges,
} from "./editor"
import { expect, openAdmin, PHONE, test } from "./test"

const BLOCK = "Rich text"

const text = (value: string, ...marks: object[]) => ({
  type: "text",
  text: value,
  ...(marks.length > 0 && { marks }),
})
const bold = { type: "bold" }
const italic = { type: "italic" }
const link = (href: string) => ({ type: "link", attrs: { href } })
const lineBreak = { type: "hardBreak" }
const paragraph = (...content: object[]) => ({ type: "paragraph", content })
const heading = (level: number, ...content: object[]) => ({
  type: "heading",
  attrs: { level },
  content,
})
const list = (type: string, ...items: object[][]) => ({
  type,
  content: items.map((content) => ({ type: "listItem", content })),
})
const documentOf = (...content: object[]) => ({ type: "doc", content })

const box = (page: Page) => field(page, "Content")
const toolbar = (page: Page) =>
  editor(page).getByRole("toolbar", { name: "Formatting of Content" })
const button = (page: Page, name: string) =>
  toolbar(page).getByRole("button", { name, exact: true })
const linkForm = (page: Page) => page.getByRole("dialog", { name: "Link" })
const address = (page: Page) =>
  linkForm(page).getByRole("textbox", { name: "Link address" })

type Tools = {
  post: (path: string, body: object) => Promise<any>
  get: (path: string) => Promise<any>
}

/** Opens a page with one rich text, and gives back what reads the saved one. */
async function openText(page: Page, { post, get }: Tools, content?: object) {
  const { entry } = await post(ENTRIES, {
    type: "page",
    title: "About",
    blocks: [
      {
        type: "rich_text",
        fields: { content: content ? JSON.stringify(content) : "" },
      },
    ],
  })
  await openAdmin(page, `${PATH}/${entry.id}`)
  await editor(page)
    .getByRole("listitem")
    .getByRole("heading", { level: 3 })
    .getByRole("button")
    .first()
    .click()
  await expect(box(page)).toBeVisible()
  const stored = async (): Promise<string> =>
    (await get(`${ENTRIES}/${entry.id}`)).entry.draft.blocks[0].fields.content
  return {
    entry,
    stored,
    /** Waits until everything is saved. */
    saved: async () => {
      await expect(progress(page)).toHaveText("Saved")
      const value = await stored()
      return value === "" ? "" : JSON.parse(value)
    },
  }
}

/** Selects what is before the cursor. */
async function selectBack(page: Page, characters: number) {
  for (let count = 0; count < characters; count++) {
    await page.keyboard.press("Shift+ArrowLeft")
  }
}

test("each format of the toolbar is in the saved draft", async ({
  page,
  post,
  get,
}) => {
  const { saved } = await openText(page, { post, get })
  await box(page).click()

  await button(page, "Large heading").click()
  await expect(button(page, "Large heading")).toHaveAttribute(
    "aria-pressed",
    "true"
  )
  await expect(box(page)).toBeFocused()
  await page.keyboard.type("Large")
  await page.keyboard.press("Enter")
  await button(page, "Small heading").click()
  await page.keyboard.type("Small")
  await page.keyboard.press("Enter")
  await expect(button(page, "Small heading")).toHaveAttribute(
    "aria-pressed",
    "false"
  )

  await page.keyboard.type("Plain ")
  await button(page, "Bold").click()
  await page.keyboard.type("bold ")
  await button(page, "Italic").click()
  await page.keyboard.type("both")
  await button(page, "Bold").click()
  await page.keyboard.type(" italic")
  await button(page, "Italic").click()
  await button(page, "Line break").click()
  await page.keyboard.type("next line")
  await page.keyboard.press("Enter")

  await button(page, "Bulleted list").click()
  await page.keyboard.type("One")
  await page.keyboard.press("Enter")
  await page.keyboard.type("Two")
  await page.keyboard.press("Enter")
  await page.keyboard.press("Tab")
  await button(page, "Numbered list").click()
  await expect(button(page, "Numbered list")).toHaveAttribute(
    "aria-pressed",
    "true"
  )
  await expect(button(page, "Bulleted list")).toHaveAttribute(
    "aria-pressed",
    "false"
  )
  await page.keyboard.type("Inside")

  expect(await saved()).toEqual(
    documentOf(
      heading(2, text("Large")),
      heading(3, text("Small")),
      paragraph(
        text("Plain "),
        text("bold ", bold),
        text("both", bold, italic),
        text(" italic", italic),
        lineBreak,
        text("next line")
      ),
      list(
        "bulletList",
        [paragraph(text("One"))],
        [
          paragraph(text("Two")),
          list("orderedList", [paragraph(text("Inside"))]),
        ]
      )
    )
  )
  // It is shown as what it is, and not only stored.
  await expect(box(page).getByRole("heading", { level: 2 })).toHaveText("Large")
  await expect(box(page).getByRole("heading", { level: 3 })).toHaveText("Small")

  // Each of them can be taken off again.
  await button(page, "Numbered list").click()
  await button(page, "Bulleted list").click()
  await page.keyboard.press("ControlOrMeta+Home")
  await button(page, "Large heading").click()
  const { content } = await saved()
  expect(content[0]).toEqual(paragraph(text("Large")))
  expect(JSON.stringify(content)).not.toContain("orderedList")
})

test("a closed block shows how its text begins, also a new one", async ({
  page,
  post,
  get,
}) => {
  const { saved } = await openText(page, { post, get })
  await box(page).click()
  await page.keyboard.press("Enter")
  await page.keyboard.type("Since 1990")
  await page.keyboard.press("Enter")
  await page.keyboard.type("Second")
  await saved()
  await editor(page)
    .getByRole("button", { name: `${BLOCK}: Since 1990`, exact: true })
    .click()
  await expect(box(page)).toBeHidden()
  await expect(
    editor(page).getByRole("listitem").getByRole("heading", { level: 3 })
  ).toHaveText(/^Rich text\s*Since 1990$/)

  await editor(page).getByRole("button", { name: "Add block" }).click()
  await page
    .getByRole("dialog", { name: "Add a block" })
    .getByRole("button", { name: BLOCK })
    .click()
  await expect(box(page)).toBeFocused()
  await page.keyboard.type("New")
  await expect(progress(page)).toHaveText("Saved")
  await expect(box(page)).toBeFocused()
  await expect(box(page)).toHaveText("New")
  // What the browser does by itself for an input.
  await field(page, "Title").focus()
  await editor(page).getByText("Content", { exact: true }).last().click()
  await expect(box(page)).toBeFocused()
})

test("text from a web page is saved without what a page cannot have", async ({
  page,
  post,
  get,
  context,
}) => {
  const { saved } = await openText(page, { post, get })
  const website = await context.newPage()
  await website.setContent(`
    <h2>Our shop</h2>
    <p style="color: red; text-align: center">
      A <b>bold</b> and <span style="color: blue">blue</span> text,
      <u>underlined</u>, with a <a href="https://example.com/a" target="_top"
      class="theirs" rel="opener" title="Theirs"
      onclick="alert(1)">good</a> and a <a href="javascript:alert(1)">bad</a>
      link<img alt="A cat" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">.
    </p>
    <table><tbody>
      <tr><td>Monday</td><td>9 to 5</td></tr>
      <tr><td>Sunday</td><td>Closed</td></tr>
      <tr><td><p>Easter</p></td><td><p>10 to 2,</p><p><b>no</b> café</p></td></tr>
      <tr><td><div>May 1</div></td><td><div>Closed<br>all day</div></td></tr>
    </tbody></table>
    <table><tbody><tr><td>
      <h3>Layout</h3>
      <table><tbody><tr><th>Phone</th><td>123</td></tr></tbody></table>
    </td></tr></tbody></table>
    <ol start="4"><li>Fourth</li></ol>
    <hr>
    <h1>The end</h1>
  `)
  await website.keyboard.press("ControlOrMeta+A")
  await website.keyboard.press("ControlOrMeta+C")
  await website.close()

  await box(page).click()
  await page.keyboard.press("ControlOrMeta+V")

  await expect(box(page)).toContainText("The end")
  const { content } = await saved()
  expect(content.slice(0, 2)).toEqual([
    heading(2, text("Our shop")),
    paragraph(
      text("A "),
      text("bold", bold),
      text(" and blue text, underlined, with a "),
      text("good", link("https://example.com/a")),
      text(" and a bad link.")
    ),
  ])
  expect(content.slice(2)).toEqual([
    paragraph(text("Monday 9 to 5")),
    paragraph(text("Sunday Closed")),
    paragraph(text("Easter 10 to 2, "), text("no", bold), text(" café")),
    paragraph(text("May 1 Closed all day")),
    // A table around another one is there for the layout, and has no rows.
    heading(3, text("Layout")),
    paragraph(text("Phone 123")),
    list("orderedList", [paragraph(text("Fourth"))]),
    paragraph(text("The end")),
  ])
  // Of the link, only the address comes from the page.
  const pasted = box(page).getByRole("link", { name: "good" })
  await expect(pasted).toHaveAttribute("href", "https://example.com/a")
  await expect(pasted).toHaveAttribute("rel", "noopener noreferrer nofollow")
  await expect(pasted).toHaveAttribute("target", "_blank")
  await expect(pasted).not.toHaveAttribute("class")
  await expect(pasted).not.toHaveAttribute("title")
  // The number of the list is not saved, so it is not shown either.
  await expect(box(page).locator("ol")).not.toHaveAttribute("start")
  await expect(box(page).locator("img, table, hr, u, [style]")).toHaveCount(0)
})

test("a link is added, changed, refused and removed", async ({
  page,
  post,
  get,
}) => {
  const { saved } = await openText(page, { post, get })
  await box(page).click()
  await page.keyboard.type("Ask us")
  await selectBack(page, 2)

  await button(page, "Link").click()
  await expect(address(page)).toBeFocused()
  await expect(
    linkForm(page).getByRole("button", { name: "Remove link" })
  ).toBeHidden()
  await address(page).fill("  /contact ")
  await page.keyboard.press("Enter")
  await expect(linkForm(page)).toBeHidden()
  await expect(box(page)).toBeFocused()
  await expect(button(page, "Link")).toHaveAttribute("aria-pressed", "true")
  expect(await saved()).toEqual(
    documentOf(paragraph(text("Ask "), text("us", link("/contact"))))
  )

  // What is typed after a link is not part of it.
  await page.keyboard.press("ArrowRight")
  await page.keyboard.type(" now")
  expect(await saved()).toEqual(
    documentOf(
      paragraph(text("Ask "), text("us", link("/contact")), text(" now"))
    )
  )

  // With the cursor inside, all of the link changes, and a refused address none.
  await selectBack(page, 5)
  await page.keyboard.press("ArrowLeft")
  await button(page, "Link").click()
  await expect(address(page)).toHaveValue("/contact")
  for (const refused of ["example.com", "javascript:alert(1)", "//host", ""]) {
    await address(page).fill(refused)
    await expect(address(page)).not.toHaveAttribute("aria-invalid")
    await linkForm(page).getByRole("button", { name: "Save link" }).click()
    await expect(address(page)).toHaveAttribute("aria-invalid", "true")
    await expect(address(page)).toHaveAccessibleDescription(
      /^Start the link with https:\/\//
    )
    await expect(address(page)).toBeFocused()
  }
  // Leaving it changes nothing, and the editor stays open.
  await page.keyboard.press("Escape")
  await expect(linkForm(page)).toBeHidden()
  await expect(button(page, "Link")).toBeFocused()
  await button(page, "Link").click()
  await expect(address(page)).toHaveValue("/contact")
  await address(page).fill("mailto:anna@example.com")
  await linkForm(page).getByRole("button", { name: "Save link" }).click()
  await expect(linkForm(page)).toBeHidden()
  await expect(box(page)).toBeFocused()
  expect(await saved()).toEqual(
    documentOf(
      paragraph(
        text("Ask "),
        text("us", link("mailto:anna@example.com")),
        text(" now")
      )
    )
  )
  // The cursor is where it was, so nothing is replaced by the next key.
  await page.keyboard.type("!")
  await expect(box(page)).toHaveText("Ask u!s now")

  await button(page, "Link").click()
  await linkForm(page).getByRole("button", { name: "Remove link" }).click()
  await expect(button(page, "Link")).toHaveAttribute("aria-pressed", "false")
  expect(await saved()).toEqual(documentOf(paragraph(text("Ask u!s now"))))

  // Without a selection, the address is the text.
  await page.keyboard.press("End")
  await button(page, "Link").click()
  await address(page).fill("https://example.com")
  await page.keyboard.press("Enter")
  expect(await saved()).toEqual(
    documentOf(
      paragraph(
        text("Ask u!s now"),
        text("https://example.com", link("https://example.com"))
      )
    )
  )
})

test("a text without anything to read is stored as an empty one", async ({
  page,
  post,
  get,
}) => {
  const { stored, saved } = await openText(
    page,
    { post, get },
    documentOf(paragraph(text("Gone")))
  )
  await box(page).click()
  await page.keyboard.press("ControlOrMeta+A")
  await page.keyboard.press("Delete")
  await expect(box(page)).toHaveText("")
  await saved()
  expect(await stored()).toBe("")

  // Formatting alone is nothing to save.
  const sent = watchChanges(page)
  await button(page, "Bulleted list").click()
  await expect(box(page).getByRole("listitem")).toHaveCount(1)
  await page.waitForTimeout(1_000)
  expect(sent).toEqual([])
})

test("a text that is only looked at is not saved again", async ({
  page,
  post,
  get,
}) => {
  const content = documentOf(
    heading(2, text("Two")),
    paragraph(
      // In another order than Tiptap has them.
      text("a", link("/a"), italic, bold),
      lineBreak,
      text("b", bold),
      text("c", bold)
    ),
    { type: "paragraph" },
    list(
      "orderedList",
      [paragraph(text("d")), heading(3, text("Three"))],
      [paragraph(), list("bulletList", [paragraph(text("e"))])]
    )
  )
  const { entry, stored } = await openText(page, { post, get }, content)
  const before = await stored()
  const sent = watchChanges(page)

  await expect(box(page)).toContainText("Three")
  await box(page).getByText("Two").click()
  await page.keyboard.press("ControlOrMeta+End")
  await button(page, "Link").click()
  await page.keyboard.press("Escape")
  await expect(linkForm(page)).toBeHidden()
  await field(page, "Title").click()
  // Longer than the pause that starts a save.
  await page.waitForTimeout(1_000)
  await close(page)
  await expect(editor(page)).toBeHidden()

  expect(sent).toEqual([])
  expect(await stored()).toBe(before)
  const { draft } = (await get(`${ENTRIES}/${entry.id}`)).entry
  expect(draft.revision).toBe(entry.draft.revision)
})

test("the keyboard alone reaches and uses the toolbar", async ({
  page,
  post,
  get,
}) => {
  const { saved } = await openText(page, { post, get })
  const bar = editor(page).getByRole("button", { name: BLOCK, exact: true })
  await bar.focus()
  await page.keyboard.press("Tab")
  await page.keyboard.press("Tab")

  // One stop for all of the buttons, and the arrow keys between them.
  await expect(button(page, "Large heading")).toBeFocused()
  await page.keyboard.press("ArrowRight")
  await expect(button(page, "Small heading")).toBeFocused()
  await page.keyboard.press("End")
  await expect(button(page, "Link")).toBeFocused()
  await page.keyboard.press("ArrowRight")
  await expect(button(page, "Large heading")).toBeFocused()
  await page.keyboard.press("ArrowLeft")
  await expect(button(page, "Link")).toBeFocused()
  await page.keyboard.press("Home")
  await expect(button(page, "Large heading")).toBeFocused()
  await page.keyboard.press("Tab")
  await expect(box(page)).toBeFocused()

  // Back to it, also from a list, where Shift+Tab is for the item.
  await page.keyboard.type("- One")
  await page.keyboard.press("Enter")
  await page.keyboard.press("Alt+F10")
  await expect(button(page, "Large heading")).toBeFocused()
  await page.keyboard.press("ArrowRight")
  await page.keyboard.press("ArrowRight")
  await expect(button(page, "Bold")).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(box(page)).toBeFocused()
  await page.keyboard.type("Two ")
  await page.keyboard.press("Alt+F10")
  await expect(button(page, "Bold")).toBeFocused()
  await page.keyboard.press("Space")
  await expect(box(page)).toBeFocused()
  await page.keyboard.press("Alt+F10")
  await page.keyboard.press("End")
  await page.keyboard.press("Enter")
  await expect(address(page)).toBeFocused()
  // The arrow keys belong to the address here.
  await page.keyboard.type("/b")
  await page.keyboard.press("Home")
  await page.keyboard.press("ArrowRight")
  await expect(address(page)).toBeFocused()
  await page.keyboard.type("a")
  await page.keyboard.press("Enter")
  await expect(box(page)).toBeFocused()

  expect(await saved()).toEqual(
    documentOf(
      list(
        "bulletList",
        [paragraph(text("One"))],
        [paragraph(text("Two ", bold), text("/ab", link("/ab")))]
      )
    )
  )
})

test("on a phone, the toolbar and the form of a link fit the screen", async ({
  page,
  post,
  get,
}) => {
  await page.setViewportSize(PHONE)
  await openText(page, { post, get }, documentOf(paragraph(text("Hello"))))
  const buttons = toolbar(page).getByRole("button")
  await expect(buttons).toHaveCount(8)
  for (const item of await buttons.all()) {
    const { x, width, height } = (await item.boundingBox())!
    expect(x).toBeGreaterThanOrEqual(0)
    expect(x + width).toBeLessThanOrEqual(PHONE.width)
    expect(height).toBeGreaterThanOrEqual(44)
  }
  await button(page, "Link").click()
  await expect(async () => {
    const { x, width } = (await linkForm(page).boundingBox())!
    expect(x).toBeGreaterThanOrEqual(0)
    expect(x + width).toBeLessThanOrEqual(PHONE.width)
  }).toPass({ timeout: 5_000 })
})
