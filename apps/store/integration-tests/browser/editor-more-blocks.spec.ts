/** The blocks beside Hero and Rich text, and their forms. */
import type { Locator, Page } from "@playwright/test"
import {
  addUser,
  answerOf,
  button,
  changesDialog,
  editor,
  ENTRIES,
  expectLive,
  field,
  PATH,
  progress,
  prompt,
  publishPage,
  tapHeight,
  toggle,
} from "./editor"
import { imageCard, picker, pickerButton, storeImage, tile } from "./images"
import { expect, openAdmin, PHONE, setLocales, test } from "./test"

const DE = "de-DE"

const drawer = (page: Page) => page.getByRole("dialog", { name: "Add a block" })
const addButton = (page: Page) => button(page, "Add block")
async function addBlock(page: Page, label: string) {
  await addButton(page).click()
  await drawer(page).getByRole("button", { name: label }).click()
  await expect(drawer(page)).toBeHidden()
}
/** The choice of the side that the image is on. */
const side = (page: Page) =>
  editor(page).getByRole("combobox", { name: "Image side" })
const option = (page: Page, name: string | RegExp) =>
  page.getByRole("option", { name, exact: true })
const addImage = (page: Page) => button(page, "Add image: Image")
const preview = (page: Page) => editor(page).frameLocator("iframe")
const problems = (page: Page) =>
  editor(page).getByRole("region", { name: /^Fix \d+ things? to publish$/ })

const imageWithText = (fields: object = {}, others: object = {}) => ({
  type: "image_with_text",
  fields: { heading: "Our workshop", text: "Two mills", ...fields },
  ...others,
})
const callToAction = (fields: object = {}) => ({
  type: "call_to_action",
  fields: {
    heading: "Visit us",
    button_label: "Contact",
    button_link: "/contact",
    ...fields,
  },
})
const about = (...blocks: object[]) => ({
  type: "page",
  title: "About",
  slug: "about",
  blocks,
})

/** Where a part of the page is, once it is there. */
async function boxOf(part: Locator) {
  await expect(part).toBeVisible()
  return (await part.boundingBox())!
}

// Also after a test that failed.
test.afterEach(({ get, post }) => setLocales(get, post))

test("an Image with text is made, and its image changes sides by keyboard", async ({
  page,
  request,
  get,
  post,
}) => {
  const image = await storeImage(request, "loom.png", { alt: "A loom" })
  const { entry } = await post(ENTRIES, about())
  const stored = async () =>
    (await get(`${ENTRIES}/${entry.id}`)).entry.draft.blocks
  await openAdmin(page, `${PATH}/${entry.id}`)

  await addBlock(page, "Image with text")
  await expect(addImage(page)).toBeFocused()
  // The image is on the left until someone moves it. Only the button is optional.
  await expect(side(page)).toHaveText("Left")
  await expect(editor(page).locator(".sfs-block-fields label")).toHaveText([
    "Image",
    "Heading",
    "Text",
    "Image side",
    "Button label (optional)",
    "Button link (optional)",
  ])

  await addImage(page).click()
  await tile(page, "loom.png").click()
  await pickerButton(page, "Use image").click()
  await expect(picker(page)).toBeHidden()
  await field(page, "Heading").fill("Our workshop")
  await field(page, "Text").fill("Two mills\nand a loom")
  await expect(progress(page)).toHaveText("Saved")
  const section = preview(page).locator(".image-with-text")
  await expect(section).toHaveAttribute("data-image-side", "left")
  await expect(section.getByRole("img", { name: "A loom" })).toBeAttached()

  // From the text to the choice, and to the other side.
  await field(page, "Text").focus()
  await page.keyboard.press("Tab")
  await expect(side(page)).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(option(page, "Left")).toBeFocused()
  await page.keyboard.press("ArrowDown")
  await expect(option(page, "Right")).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(option(page, "Right")).toBeHidden()
  await expect(side(page)).toHaveText("Right")
  await expect(side(page)).toBeFocused()
  await expect(section).toHaveAttribute("data-image-side", "right")

  // Beside the text when there is room, and above it on a phone all the same.
  const shown = section.getByRole("img", { name: "A loom" })
  const text = section.getByRole("heading", { name: "Our workshop" })
  await expect(async () => {
    expect((await boxOf(shown)).x).toBeGreaterThan((await boxOf(text)).x)
  }).toPass({ timeout: 5_000 })
  await button(page, "Phone").click()
  await expect(async () => {
    const image = await boxOf(shown)
    const heading = await boxOf(text)
    expect(image.x).toBe(heading.x)
    expect(image.y + image.height).toBeLessThanOrEqual(heading.y)
  }).toPass({ timeout: 5_000 })
  await button(page, "Desktop").click()
  await side(page).focus()

  // Leaving the list changes nothing, and does not close the editor.
  await page.keyboard.press("Enter")
  await page.keyboard.press("ArrowUp")
  await page.keyboard.press("Escape")
  await expect(option(page, "Left")).toBeHidden()
  await expect(side(page)).toHaveText("Right")
  await page.keyboard.press("Tab")
  await expect(field(page, "Button label")).toBeFocused()
  await page.keyboard.type("About us")
  await field(page, "Button link").fill("/about")

  // A click on the label leads to the choice, but does not open it.
  await editor(page).getByText("Image side", { exact: true }).click()
  await expect(side(page)).toBeFocused()
  await expect(side(page)).toHaveAttribute("aria-expanded", "false")

  await expect(progress(page)).toHaveText("Saved")
  expect(await stored()).toEqual([
    {
      id: expect.stringMatching(/^sfimagetext_/),
      type: "image_with_text",
      locales: null,
      fields: {
        image,
        heading: "Our workshop",
        text: "Two mills\nand a loom",
        image_side: "right",
        button_label: "About us",
        button_link: "/about",
      },
      translations: {},
    },
  ])
  await page.reload()
  await toggle(page, "Image with text: Our workshop").click()
  await expect(side(page)).toHaveText("Right")

  await publishPage(page)
  await expectLive(page, "About")
})

test("a Call to action is made, and shown in the preview", async ({
  page,
  get,
  post,
}) => {
  const { entry } = await post(ENTRIES, about())
  await openAdmin(page, `${PATH}/${entry.id}`)

  await addBlock(page, "Call to action")
  await expect(field(page, "Heading")).toBeFocused()
  await expect(editor(page).locator(".sfs-block-fields label")).toHaveText([
    "Heading",
    "Text (optional)",
    "Button label",
    "Button link",
  ])
  await page.keyboard.type("Visit us")
  await field(page, "Text").fill("Open on weekdays")
  await field(page, "Button label").fill("Contact")
  await field(page, "Button link").fill("/contact")

  // The label and its link are side by side.
  const label = await boxOf(field(page, "Button label"))
  const link = await boxOf(field(page, "Button link"))
  expect(link.y).toBe(label.y)
  expect(link.x).toBeGreaterThan(label.x + label.width)

  await expect(progress(page)).toHaveText("Saved")
  const section = preview(page).locator(".call-to-action")
  await expect(section).toContainText("Open on weekdays")
  await expect(section.getByRole("link", { name: "Contact" })).toHaveAttribute(
    "href",
    "/contact"
  )
  const { draft } = (await get(`${ENTRIES}/${entry.id}`)).entry
  expect(draft.blocks).toMatchObject([
    {
      id: expect.stringMatching(/^sfcta_/),
      fields: {
        heading: "Visit us",
        text: "Open on weekdays",
        button_label: "Contact",
        button_link: "/contact",
      },
    },
  ])
  await publishPage(page)
  await expectLive(page, "About")
})

test("a Contact form says where its messages arrive, and needs its texts", async ({
  page,
  get,
  post,
}) => {
  await setLocales(get, post, "en-US", DE)
  const { entry } = await post(ENTRIES, about())
  await openAdmin(page, `${PATH}/${entry.id}`)
  await addBlock(page, "Contact form")
  await expect(field(page, "Heading")).toBeFocused()
  const note = editor(page).getByText(
    "You’ll find them under Form messages."
  )
  await expect(note).toBeVisible()
  await field(page, "Heading").fill("Write to us")
  await expect(
    preview(page).getByRole("heading", { name: "Write to us" })
  ).toBeVisible()
  await publishPage(page)
  await expect(problems(page).getByRole("listitem")).toHaveText([
    /^Contact form: add /,
  ])

  // It is about the form, and nothing to translate.
  await editor(page).getByRole("combobox", { name: "Language" }).click()
  await option(page, /^German/).click()
  await expect(field(page, "Heading")).toBeVisible()
  await expect(note).toHaveCount(0)
})

test("a refused publish leads to each field that is missing", async ({
  page,
  request,
  post,
}) => {
  await storeImage(request, "loom.png")
  const { entry } = await post(
    ENTRIES,
    about(
      { type: "image_with_text", fields: { button_label: "About us" } },
      { type: "call_to_action" }
    )
  )
  await openAdmin(page, `${PATH}/${entry.id}`)
  await publishPage(page)

  await expect(problems(page).getByRole("listitem")).toHaveText([
    "Image with text: add an image",
    "Image with text: add a heading",
    "Image with text: add text",
    "Image with text: add a button link, or leave both empty",
    "Call to action: add a heading",
    "Call to action: add a button label",
    "Call to action: add a button link",
  ])
  const lead = async (name: string, target: Locator) => {
    await problems(page).getByRole("button", { name, exact: true }).click()
    await expect(target).toBeFocused()
  }
  await lead("Image with text: add an image", addImage(page))
  await expect(addImage(page)).toHaveAccessibleDescription("Add an image")
  await addImage(page).click()
  await tile(page, "loom.png").click()
  await pickerButton(page, "Use image").click()
  await expect(imageCard(page, "Image")).toContainText("loom.png")
  await lead("Image with text: add a heading", field(page, "Heading"))
  await page.keyboard.type("Our workshop")
  await lead("Image with text: add text", field(page, "Text"))
  await page.keyboard.type("Two mills")
  await lead(
    "Image with text: add a button link, or leave both empty",
    field(page, "Button link")
  )
  await page.keyboard.type("/about")
  await toggle(page, "Image with text: Our workshop").click()

  await lead("Call to action: add a heading", field(page, "Heading"))
  await page.keyboard.type("Visit us")
  await lead("Call to action: add a button label", field(page, "Button label"))
  await expect(field(page, "Button label")).toHaveAccessibleDescription(
    "Add a button label"
  )
  await page.keyboard.type("Contact")
  await lead("Call to action: add a button link", field(page, "Button link"))
  await page.keyboard.type("/contact")
  await expect(problems(page)).toBeHidden()

  await publishPage(page)
  await expectLive(page, "About")
})

test("a language has the texts, but not the side of the image", async ({
  page,
  request,
  get,
  post,
}) => {
  await setLocales(get, post, DE)
  const image = await storeImage(request, "loom.png")
  const { entry } = await post(
    ENTRIES,
    about(
      imageWithText({
        image,
        image_side: "right",
        button_label: "About us",
        button_link: "/about",
      })
    )
  )
  await openAdmin(page, `${PATH}/${entry.id}`)
  await editor(page).getByRole("combobox", { name: "Language" }).click()
  await page.getByRole("option", { name: /^German/ }).click()

  await expect(editor(page)).toContainText(
    "Blocks are the same in every language, so add, move or set them up in the original."
  )
  await toggle(page, "Image with text: Our workshop").click()
  await expect(field(page, "Heading")).toHaveValue("")
  await expect(imageCard(page, "Image")).toContainText("Same as in English")
  await expect(side(page)).toHaveCount(0)
  await expect(editor(page).getByText("Image side")).toHaveCount(0)

  await field(page, "Heading").fill("Unsere Werkstatt")
  await field(page, "Button label").fill("Über uns")
  await expect(progress(page)).toHaveText("Saved")
  const section = preview(page).locator(".image-with-text")
  await expect(section).toContainText("Unsere Werkstatt")
  await expect(section).toContainText("Two mills")
  await expect(section).toHaveAttribute("data-image-side", "right")
  const { draft } = (await get(`${ENTRIES}/${entry.id}`)).entry
  expect(draft.blocks[0].translations).toEqual({
    [DE]: {
      heading: { value: "Unsere Werkstatt", original: "Our workshop" },
      button_label: { value: "Über uns", original: "About us" },
    },
  })
})

test("a new block has nothing to lose, but another side is a change", async ({
  page,
  request,
  get,
  post,
}) => {
  const { entry } = await post(ENTRIES, about(imageWithText()))
  await openAdmin(page, `${PATH}/${entry.id}`)
  const remove = async (name: string) => {
    await button(page, `${name} actions`).click()
    await page.getByRole("menuitem", { name: "Remove" }).click()
  }
  const blocks = editor(page).getByRole("heading", { level: 3 })

  await addBlock(page, "Image with text")
  await expect(blocks).toHaveCount(2)
  await remove("Image with text")
  await expect(blocks).toHaveCount(1)
  await expect(prompt(page)).toBeHidden()
  await expect(progress(page)).toHaveText("Saved")

  await toggle(page, "Image with text: Our workshop").click()
  const { draft } = (await get(`${ENTRIES}/${entry.id}`)).entry
  await answerOf(
    request.post(`${ENTRIES}/${entry.id}`, {
      data: { revision: draft.revision, title: "Theirs", slug: "about" },
      headers: await addUser(request, "Jane", "Doe"),
    })
  )
  await side(page).click()
  await option(page, "Right").click()
  await expect(changesDialog(page).getByRole("listitem")).toHaveText([
    /Image side\s*Right/,
  ])
})

test("on a phone, both forms fit and are large enough for a finger", async ({
  page,
  post,
}) => {
  const { entry } = await post(
    ENTRIES,
    about(imageWithText(), callToAction({ text: "Open on weekdays" }))
  )
  await page.setViewportSize(PHONE)
  await openAdmin(page, `${PATH}/${entry.id}`)
  /** One below the other, inside the screen, and high enough. */
  const fits = async (...parts: Locator[]) => {
    let bottom = 0
    for (const part of parts) {
      await part.scrollIntoViewIfNeeded()
      const box = await boxOf(part)
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width)
      expect(await tapHeight(part)).toBeGreaterThanOrEqual(44)
      const top = await part.evaluate(
        (element) =>
          element.getBoundingClientRect().top +
          element.closest(".sfs-editor-body")!.scrollTop
      )
      expect(top).toBeGreaterThanOrEqual(bottom)
      bottom = top + box.height
    }
  }

  await toggle(page, "Image with text: Our workshop").click()
  await fits(
    addImage(page),
    field(page, "Heading"),
    field(page, "Text"),
    side(page),
    field(page, "Button label"),
    field(page, "Button link")
  )
  await side(page).click()
  await expect(option(page, "Left")).toBeVisible()
  expect(await tapHeight(option(page, "Right"))).toBeGreaterThanOrEqual(44)
  await option(page, "Right").click()
  await expect(side(page)).toHaveText("Right")
  await toggle(page, "Image with text: Our workshop").click()

  await toggle(page, "Call to action: Visit us").click()
  await fits(
    field(page, "Heading"),
    field(page, "Text"),
    field(page, "Button label"),
    field(page, "Button link")
  )
  const isTooWide = await editor(page).evaluate(
    (element) => element.scrollWidth > element.clientWidth
  )
  expect(isTooWide).toBe(false)
})
