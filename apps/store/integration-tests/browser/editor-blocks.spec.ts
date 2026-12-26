import type { Page } from "@playwright/test"
import {
  editor,
  ENTRIES,
  field,
  holdChanges,
  OWN_ADDRESS,
  PATH,
  progress,
  prompt,
  richTextBox,
  tab,
  tapHeight,
  toggle as bar,
  watchChanges,
} from "./editor"
import { expect, openAdmin, PHONE, test } from "./test"

const blocks = (page: Page) => editor(page).getByRole("listitem")
const menu = (page: Page, name: string) =>
  editor(page).getByRole("button", { name: `${name} actions`, exact: true })
const addButton = (page: Page) =>
  editor(page).getByRole("button", { name: "Add block" })
const drawer = (page: Page) => page.getByRole("dialog", { name: "Add a block" })
const action = (page: Page, name: string) =>
  page.getByRole("menuitem", { name })

/** What the bars say, from top to bottom. */
const order = (page: Page) =>
  blocks(page).getByRole("heading", { level: 3 })
/** The same buttons as `bar`, from top to bottom. */
const toggles = (page: Page) =>
  blocks(page).getByRole("button", { name: /^(Open|Close) / })

async function choose(page: Page, block: string, name: string) {
  await menu(page, block).click()
  await action(page, name).click()
}

async function addBlock(page: Page, label: string) {
  await addButton(page).click()
  await drawer(page).getByRole("button", { name: label }).click()
  await expect(drawer(page)).toBeHidden()
}

const hero = (heading: string) => ({ type: "hero", fields: { heading } })
const richText = (text: string) => ({
  type: "rich_text",
  fields: {
    content: JSON.stringify({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text }] }],
    }),
  },
})

test("a Hero can be the first thing on a new page, and has its fields after a reload", async ({
  page,
  get,
}) => {
  await openAdmin(page, `${PATH}/create`)
  await expect(addButton(page)).toBeVisible()
  await expect(blocks(page)).toHaveCount(0)

  await addBlock(page, "Hero")

  await expect(field(page, "Heading")).toBeFocused()
  await expect(blocks(page)).toHaveCount(1)
  await page.keyboard.type("Hello")
  await field(page, "Text").fill("One\ntwo")
  await field(page, "Button label").fill("Contact")
  await field(page, "Button link").fill("/contact")
  await expect(progress(page)).toHaveText("Saved")
  await expect(page).toHaveURL(OWN_ADDRESS)

  await page.reload()
  await expect(bar(page, "Hero: Hello")).toHaveAttribute(
    "aria-expanded",
    "false"
  )
  await expect(field(page, "Heading")).toBeHidden()
  await bar(page, "Hero: Hello").click()
  await expect(field(page, "Heading")).toHaveValue("Hello")
  await expect(field(page, "Text")).toHaveValue("One\ntwo")
  await expect(field(page, "Button label")).toHaveValue("Contact")
  await expect(field(page, "Button link")).toHaveValue("/contact")
  await expect(
    editor(page).getByRole("button", { name: "Add image: Image" })
  ).toHaveText("Add image")
  const { entries } = await get(ENTRIES)
  expect(entries).toHaveLength(1)
  const { draft } = (await get(`${ENTRIES}/${entries[0].id}`)).entry
  expect(draft.blocks).toEqual([
    {
      id: expect.stringMatching(/^sfhero_/),
      type: "hero",
      locales: null,
      fields: {
        heading: "Hello",
        text: "One\ntwo",
        image: "",
        button_label: "Contact",
        button_link: "/contact",
      },
      translations: {},
    },
  ])
})

test("the drawer finds a block by its name or description, and adds it at the end", async ({
  page,
  post,
  get,
}) => {
  const { entry } = await post(ENTRIES, {
    type: "page",
    title: "About",
    blocks: [hero("First"), richText("Since 1990")],
  })
  await openAdmin(page, `${PATH}/${entry.id}`)
  await expect(order(page)).toHaveText([/^Hero\s*First$/, /^Rich text\s*Since 1990$/])

  await addButton(page).click()
  const search = drawer(page).getByRole("searchbox", { name: "Search blocks" })
  const offered = drawer(page).getByRole("listitem")
  await expect(search).toBeFocused()
  await expect(offered).toHaveText([
    /^Hero.*Large heading, text, image and a button$/,
    /^Product grid.*Products you pick, or one collection$/,
    /^Image with text.*An image on the left or right of a text$/,
    /^Rich text.*Headings, paragraphs, lists and links$/,
    /^FAQ.*Questions that open to show the answer$/,
    /^Call to action.*A short heading and one button$/,
  ])
  await search.fill("LISTS")
  await expect(offered).toHaveText([/^Rich text/])
  await search.fill("nothing like it")
  await expect(offered).toHaveCount(0)
  await expect(drawer(page)).toContainText("No block matches your search.")

  // Leaving it adds nothing, and the editor stays open.
  await page.keyboard.press("Escape")
  await expect(drawer(page)).toBeHidden()
  await expect(addButton(page)).toBeFocused()
  await expect(blocks(page)).toHaveCount(2)

  await addBlock(page, "Hero")
  await expect(field(page, "Heading")).toBeFocused()
  await page.keyboard.type("Last")
  await expect(order(page)).toHaveText([/First/, /Since 1990/, /^Hero$/])
  await expect(progress(page)).toHaveText("Saved")

  await addBlock(page, "Rich text")
  await expect(richTextBox(page)).toBeFocused()
  await expect(progress(page)).toHaveText("Saved")
  const { draft } = (await get(`${ENTRIES}/${entry.id}`)).entry
  expect(draft.blocks.slice(0, 2)).toEqual(entry.draft.blocks)
  expect(draft.blocks.map(({ fields }) => fields.heading)).toEqual([
    "First",
    undefined,
    "Last",
    undefined,
  ])
})

test("the store's own blocks are offered below the others", async ({
  page,
  post,
}) => {
  const { entry } = await post(ENTRIES, { type: "page", title: "About" })
  // As if the store had one. Registering it is not possible yet.
  await page.route("**/admin/content/definitions", async (route) => {
    const answer = await route.fetch()
    const definitions = await answer.json()
    definitions.block_types.unshift({
      type: "testimonial",
      label: "Testimonial",
      description: "A quote with a name",
      fields: [
        {
          name: "quote",
          kind: "textarea",
          label: "Quote",
          required: true,
          translatable: true,
        },
      ],
      together: [],
    })
    await route.fulfill({ response: answer, json: definitions })
  })
  await openAdmin(page, `${PATH}/${entry.id}`)

  await addButton(page).click()
  const own = drawer(page).getByRole("region", { name: "Your blocks" })
  await expect(own.getByRole("listitem")).toHaveText([/^Testimonial/])
  await expect(drawer(page).getByRole("listitem")).toHaveText([
    /^Hero/,
    /^Product grid/,
    /^Image with text/,
    /^Rich text/,
    /^FAQ/,
    /^Call to action/,
    /^Testimonial/,
  ])
  await own.getByRole("button", { name: "Testimonial" }).click()
  await expect(field(page, "Quote")).toBeFocused()
  await bar(page, "Testimonial").click()
  await expect(order(page)).toHaveText([/^Testimonial\s*No quote$/])
})

test("a save keeps the products of a grid, which are not in the form yet", async ({
  page,
  post,
  get,
}) => {
  const fields = {
    heading: "New",
    source: "products",
    products: ["prod_2", "prod_1"],
    collection: "pcol_1",
    limit: 4,
  }
  const { entry } = await post(ENTRIES, {
    type: "page",
    title: "Shop",
    blocks: [{ type: "product_grid", fields }],
  })
  await openAdmin(page, `${PATH}/${entry.id}`)
  await bar(page, "Product grid: New").click()
  await field(page, "Heading").fill("Newer")
  await expect(progress(page)).toHaveText("Saved")
  const { draft } = (await get(`${ENTRIES}/${entry.id}`)).entry
  expect(draft.blocks).toEqual([
    { ...entry.draft.blocks[0], fields: { ...fields, heading: "Newer" } },
  ])
})

test("a block stays open while another tab is shown", async ({
  page,
  post,
}) => {
  const { entry } = await post(ENTRIES, {
    type: "page",
    blocks: [hero("First"), hero("Second")],
  })
  await openAdmin(page, `${PATH}/${entry.id}`)
  await bar(page, "Hero: Second").click()
  await tab(page, "Settings").click()
  await expect(field(page, "Heading")).toBeHidden()
  await tab(page, "Content").click()
  await expect(field(page, "Heading")).toHaveValue("Second")
  await bar(page, "Hero: Second").click()
  await expect(field(page, "Heading")).toBeHidden()
})

test("nothing typed in a new block is lost while it gets its id", async ({
  page,
  post,
  get,
}) => {
  const { entry } = await post(ENTRIES, { type: "page", title: "About" })
  await openAdmin(page, `${PATH}/${entry.id}`)
  await expect(field(page, "Title")).toHaveValue("About")
  const changes = await holdChanges(page)

  await addBlock(page, "Hero")
  await page.keyboard.type("One")
  await expect.poll(changes.count).toBe(1)
  await page.keyboard.type(" two")
  // Longer than the pause that starts a save.
  await page.waitForTimeout(1_000)
  expect(changes.count()).toBe(1)
  await changes.letOneThrough()

  await expect.poll(changes.count).toBe(2)
  await expect(field(page, "Heading")).toBeFocused()
  const [stored] = (await get(`${ENTRIES}/${entry.id}`)).entry.draft.blocks
  expect(stored.id).toMatch(/^sfhero_/)
  await page.keyboard.type(" three")
  await changes.letOneThrough()
  await changes.letOneThrough()

  await expect(progress(page)).toHaveText("Saved")
  await expect(field(page, "Heading")).toBeFocused()
  await expect(field(page, "Heading")).toHaveValue("One two three")
  const { draft } = (await get(`${ENTRIES}/${entry.id}`)).entry
  expect(draft.blocks).toEqual([
    { ...stored, fields: { ...stored.fields, heading: "One two three" } },
  ])
})

test("blocks move with the menu and with the keyboard, and keep their ids", async ({
  page,
  post,
  get,
}) => {
  const { entry } = await post(ENTRIES, {
    type: "page",
    blocks: [hero("A"), hero("B"), richText("C")],
  })
  const [a, b, c] = entry.draft.blocks
  const stored = async () =>
    (await get(`${ENTRIES}/${entry.id}`)).entry.draft.blocks
  await openAdmin(page, `${PATH}/${entry.id}`)

  // At both ends, the menu says why not.
  await menu(page, "Hero: A").click()
  await expect(action(page, "Move up")).toBeDisabled()
  await expect(action(page, "Move up")).toContainText("This is the first block.")
  await expect(action(page, "Move down")).toBeEnabled()
  await page.keyboard.press("Escape")
  await expect(menu(page, "Hero: A")).toBeFocused()
  await menu(page, "Rich text: C").click()
  await expect(action(page, "Move down")).toBeDisabled()
  await expect(action(page, "Move down")).toContainText(
    "This is the last block."
  )
  await expect(action(page, "Move up")).toBeEnabled()
  await page.keyboard.press("Escape")

  await choose(page, "Hero: A", "Move down")
  await expect(order(page)).toHaveText([/B$/, /A$/, /C$/])
  await expect(menu(page, "Hero: A")).toBeFocused()
  await expect(
    editor(page).getByText("Hero: A is now block 2 of 3.")
  ).toBeAttached()
  await choose(page, "Rich text: C", "Move up")
  await expect(order(page)).toHaveText([/B$/, /C$/, /A$/])
  await expect(menu(page, "Rich text: C")).toBeFocused()
  await expect(progress(page)).toHaveText("Saved")
  expect(await stored()).toEqual([b, c, a])

  // With the keys, from the bar and from the button of its menu.
  await bar(page, "Hero: A").focus()
  await page.keyboard.press("Alt+ArrowUp")
  await expect(order(page)).toHaveText([/B$/, /A$/, /C$/])
  await expect(bar(page, "Hero: A")).toBeFocused()
  await page.keyboard.press("Alt+ArrowUp")
  await expect(order(page)).toHaveText([/A$/, /B$/, /C$/])
  await expect(bar(page, "Hero: A")).toBeFocused()
  await expect(progress(page)).toHaveText("Saved")
  expect(await stored()).toEqual([a, b, c])
  const sent = watchChanges(page)
  await page.keyboard.press("Alt+ArrowUp")
  await expect(bar(page, "Hero: A")).toBeFocused()
  await menu(page, "Rich text: C").focus()
  await page.keyboard.press("Alt+ArrowDown")
  await expect(menu(page, "Rich text: C")).toBeFocused()
  await expect(page.getByRole("menu")).toBeHidden()
  await expect(order(page)).toHaveText([/A$/, /B$/, /C$/])
  await page.waitForTimeout(1_000)
  expect(sent).toEqual([])
})

test("a duplicate has the same content and translations, and an id of its own", async ({
  page,
  post,
  get,
}) => {
  const { entry } = await post(ENTRIES, {
    type: "page",
    blocks: [
      {
        type: "hero",
        locales: ["original", "de-DE"],
        fields: { heading: "Hello", text: "There", image: "image_1" },
        translations: {
          "de-DE": {
            heading: { value: "Hallo", original: "Hi", replaces: "Servus" },
          },
        },
      },
      hero("Last"),
    ],
  })
  const [first, last] = entry.draft.blocks
  await openAdmin(page, `${PATH}/${entry.id}`)

  await choose(page, "Hero: Hello", "Duplicate")

  await expect(order(page)).toHaveText([/Hello$/, /Hello$/, /Last$/])
  await expect(toggles(page).nth(1)).toBeFocused()
  await expect(progress(page)).toHaveText("Saved")
  const { draft } = (await get(`${ENTRIES}/${entry.id}`)).entry
  const [original, copy, other] = draft.blocks
  expect([original, other]).toEqual([first, last])
  expect(copy).toEqual({
    ...first,
    id: expect.stringMatching(/^sfhero_/),
    // `replaces` is a decision about the text that Medusa has for the original.
    translations: {
      "de-DE": { heading: { value: "Hallo", original: "Hi" } },
    },
  })
  expect(copy.id).not.toBe(first.id)

  // The two are separate from now on.
  await toggles(page).nth(1).click()
  await field(page, "Heading").fill("Copy")
  await expect(progress(page)).toHaveText("Saved")
  const changed = (await get(`${ENTRIES}/${entry.id}`)).entry.draft.blocks
  expect(changed).toEqual([
    first,
    { ...copy, fields: { ...copy.fields, heading: "Copy" } },
    last,
  ])
})

test("removing a block asks first when it has content", async ({
  page,
  post,
  get,
}) => {
  const { entry } = await post(ENTRIES, {
    type: "page",
    blocks: [
      hero("A"),
      { type: "hero" },
      {
        type: "hero",
        translations: { "de-DE": { heading: { value: "Hallo" } } },
      },
    ],
  })
  const [a, , translated] = entry.draft.blocks
  const stored = async () =>
    (await get(`${ENTRIES}/${entry.id}`)).entry.draft.blocks
  await openAdmin(page, `${PATH}/${entry.id}`)

  // Nothing is lost with an empty one. The next one gets the focus.
  await blocks(page).nth(1).getByRole("button", { name: / actions$/ }).click()
  await action(page, "Remove").click()
  await expect(blocks(page)).toHaveCount(2)
  await expect(prompt(page)).toBeHidden()
  await expect(toggles(page).nth(1)).toBeFocused()
  await expect(progress(page)).toHaveText("Saved")
  expect(await stored()).toEqual([a, translated])

  // Its translations count, although they are not on the screen.
  await choose(page, "Hero", "Remove")
  await expect(prompt(page)).toContainText("Remove this block?")
  await prompt(page).getByRole("button", { name: "Cancel" }).click()
  await expect(prompt(page)).toBeHidden()
  await expect(menu(page, "Hero")).toBeFocused()
  await expect(blocks(page)).toHaveCount(2)

  await choose(page, "Hero", "Remove")
  await prompt(page).getByRole("button", { name: "Remove" }).click()
  await expect(blocks(page)).toHaveCount(1)
  // There is none after it, so the one before.
  await expect(bar(page, "Hero: A")).toBeFocused()

  await choose(page, "Hero: A", "Remove")
  await expect(prompt(page)).toContainText("Hero: A is removed from the page")
  await prompt(page).getByRole("button", { name: "Remove" }).click()
  await expect(blocks(page)).toHaveCount(0)
  await expect(addButton(page)).toBeFocused()
  await expect(progress(page)).toHaveText("Saved")
  expect(await stored()).toEqual([])
})

test("an invalid link is marked at its field, and the rest is saved", async ({
  page,
  post,
  get,
}) => {
  const { entry } = await post(ENTRIES, {
    type: "page",
    title: "About",
    blocks: [{ type: "hero", fields: { heading: "A", button_link: "/old" } }],
  })
  const fields = async () =>
    (await get(`${ENTRIES}/${entry.id}`)).entry.draft.blocks.map(
      (block) => block.fields
    )
  await openAdmin(page, `${PATH}/${entry.id}`)
  await bar(page, "Hero: A").click()

  await field(page, "Button link").fill("example.com")
  await field(page, "Heading").fill("B")

  await expect(progress(page)).toHaveText("Not everything is saved")
  await expect(field(page, "Button link")).toHaveValue("example.com")
  await expect(field(page, "Button link")).toHaveAttribute(
    "aria-invalid",
    "true"
  )
  await expect(field(page, "Button link")).toHaveAccessibleDescription(
    /^Start the link with https:\/\//
  )
  await expect(field(page, "Heading")).not.toHaveAttribute("aria-invalid")
  expect(await fields()).toMatchObject([{ heading: "B", button_link: "/old" }])

  // A closed block says so too, and so does a new one that never had a link.
  await bar(page, "Hero: B").click()
  await expect(blocks(page).first()).toContainText("Not saved")
  await addBlock(page, "Hero")
  await page.keyboard.type("New")
  await field(page, "Button link").fill("//example.com")
  await expect(progress(page)).toHaveText("Not everything is saved")
  await expect(field(page, "Button link")).toHaveAttribute(
    "aria-invalid",
    "true"
  )
  expect(await fields()).toMatchObject([
    { heading: "B", button_link: "/old" },
    { heading: "New", button_link: "" },
  ])

  await field(page, "Button link").fill("https://example.com")
  await expect(field(page, "Button link")).not.toHaveAttribute("aria-invalid")
  await bar(page, "Hero: New").click()
  await bar(page, "Hero: B").click()
  await field(page, "Button link").fill("mailto:anna@example.com")
  await expect(progress(page)).toHaveText("Saved")
  expect(await fields()).toMatchObject([
    { button_link: "mailto:anna@example.com" },
    { button_link: "https://example.com" },
  ])
})

test("on a phone, a block and the drawer fit the screen", async ({
  page,
  post,
}) => {
  const heading = "A heading that is much too long for the width of any phone"
  const { entry } = await post(ENTRIES, {
    type: "page",
    blocks: [hero(heading), hero("B")],
  })
  await page.setViewportSize(PHONE)
  await openAdmin(page, `${PATH}/${entry.id}`)
  const fits = async (...parts: ReturnType<typeof bar>[]) => {
    // The drawer slides in first.
    await expect(async () => {
      for (const part of parts) {
        const box = (await part.boundingBox())!
        expect(box.x).toBeGreaterThanOrEqual(0)
        expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width)
      }
    }).toPass({ timeout: 5_000 })
  }

  const button = menu(page, `Hero: ${heading}`)
  await fits(bar(page, `Hero: ${heading}`), button)
  for (const target of [button, bar(page, `Hero: ${heading}`), addButton(page)]) {
    expect(await tapHeight(target)).toBeGreaterThanOrEqual(44)
  }
  await bar(page, `Hero: ${heading}`).click()
  await fits(field(page, "Heading"), field(page, "Button link"))

  await addButton(page).click()
  await fits(drawer(page), drawer(page).getByRole("button", { name: "Hero" }))
  await drawer(page).getByRole("button", { name: "Hero" }).click()
  await expect(blocks(page)).toHaveCount(3)
})
