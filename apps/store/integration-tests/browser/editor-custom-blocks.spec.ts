/**
 * The store's own blocks in the editor, and what a page has from before one of
 * them changed. The tests put that in the database, because the definitions are in
 * the store's configuration.
 */
import type { Locator, Page } from "@playwright/test"
import { addUser, answerOf, button, changesDialog, editor, ENTRIES, expectLive, field, holdChanges, PATH, prompt, publishPage, startingWith, tapHeight, toggle } from "./editor"
import { picker, pickerButton, storeImage, tile } from "./images"
import { expect, openAdmin, PHONE, setLocales, test } from "./test"

const DE = "de-DE"
const NO_FIT =
  "What it has now doesn’t fit this field any more. Replace it, or take it out."

/** Not the only status here: what can be copied says when it was. */
const progress = (page: Page) => editor(page).locator(".sfs-editor-progress")
const menu = (page: Page, name: string) => button(page, `${name} actions`)
const action = (page: Page, name: string) =>
  page.getByRole("menuitem", { name })
const drawer = (page: Page) => page.getByRole("dialog", { name: "Add a block" })
const addButton = (page: Page) => button(page, "Add block")
/** What the bars say, from top to bottom. */
const order = (page: Page) =>
  editor(page).getByRole("heading", { level: 3 })
const members = (page: Page) =>
  editor(page)
    .getByRole("group", { name: "Members" })
    .getByRole("heading", { level: 4 })
    .getByRole("button")
const member = (page: Page, name: string) =>
  members(page).and(
    page.getByRole("button", { name: startingWith(name) })
  )
const problems = (page: Page) =>
  editor(page).getByRole("region", { name: /^Fix \d+ things? to publish$/ })
/** What is there and has no control, by the name of its field. */
const left = (page: Page, name: string) =>
  editor(page).getByRole("group", { name, exact: true })
/** What stands above the control that it does not fit. */
const kept = (page: Page) => left(page, "What it has now")
const takeOut = (page: Page, name: string) => button(page, `Take out: ${name}`)

/** Until it has the focus, the keys go to what is below it. */
async function isAsked(page: Page, question: string) {
  await expect(prompt(page)).toContainText(question)
  await expect(
    prompt(page).getByRole("button", { name: "Cancel" })
  ).toBeFocused()
}

async function choose(page: Page, block: string, name: string) {
  await menu(page, block).click()
  await action(page, name).click()
}

async function addBlock(page: Page, label: string) {
  await addButton(page).click()
  await drawer(page).getByRole("button", { name: label }).click()
  await expect(drawer(page)).toBeHidden()
}

async function chooseLanguage(page: Page, name: RegExp) {
  await editor(page).getByRole("combobox", { name: "Language" }).click()
  await page.getByRole("option", { name }).click()
}

const copied = async (page: Page) =>
  (await page.evaluate(() => navigator.clipboard.readText())).replace(
    /\r\n/g,
    "\n"
  )

const testimonial = (quote: string, more: object = {}) => ({
  type: "testimonial",
  fields: { quote, author: "Ada", ...more },
})
const team = (...names: string[]) => ({
  type: "team",
  fields: {
    heading: "Who we are",
    members: names.map((name) => ({ fields: { name } })),
  },
})
const about = (...blocks: object[]) => ({
  type: "page",
  title: "About",
  slug: "about",
  blocks,
})

type Sql = (query: string, values?: unknown[]) => Promise<any[]>

/** Changes the stored draft as no save can. */
async function changeDraft(
  sql: Sql,
  id: string,
  change: (blocks: any[]) => void
): Promise<void> {
  const draft = "where entry_id = $1 and status = 'draft'"
  const [{ content }] = await sql(
    `select content from storefront_studio_entry_version ${draft}`,
    [id]
  )
  change(content.blocks)
  await sql(
    `update storefront_studio_entry_version set content = $2 ${draft}`,
    [id, JSON.stringify(content)]
  )
}

test("a Testimonial and a Team are built with the mouse", async ({
  page,
  request,
  get,
  post,
}) => {
  const photo = await storeImage(request, "ada.png", { alt: "Ada at work" })
  const { entry } = await post(ENTRIES, about())
  const stored = async () =>
    (await get(`${ENTRIES}/${entry.id}`)).entry.draft.blocks
  await openAdmin(page, `${PATH}/${entry.id}`)

  await addButton(page).click()
  const own = drawer(page).getByRole("region", { name: "Your blocks" })
  await expect(own.getByRole("listitem")).toHaveText([/^Testimonial/, /^Team/])
  // One picture for all of them, which no other block has.
  const pictures = await own
    .getByRole("listitem")
    .locator("svg")
    .evaluateAll((all) => all.map((svg) => svg.innerHTML))
  expect(pictures).toHaveLength(2)
  expect(new Set(pictures).size).toBe(1)
  await own.getByRole("button", { name: "Testimonial" }).click()
  await expect(field(page, "Quote")).toBeFocused()
  await field(page, "Quote").fill("They answer within the hour.")
  await field(page, "Name").fill("Ada")
  await button(page, "Add image: Photo").click()
  await tile(page, "ada.png").click()
  await pickerButton(page, "Use image").click()
  await expect(picker(page)).toBeHidden()
  await toggle(page, "Testimonial: They answer within the hour.").click()

  await addBlock(page, "Team")
  await expect(field(page, "Heading")).toBeFocused()
  await field(page, "Heading").fill("Who we are")
  await button(page, "Add member").click()
  await expect(field(page, "Name")).toBeFocused()
  await field(page, "Name").fill("Grace")
  await field(page, "Role").fill("Weaver")
  await member(page, "Grace").click()
  await button(page, "Add member").click()
  await field(page, "Name").fill("Linus")
  await expect(members(page)).toHaveText(["GraceWeaver", "Linus"])
  await choose(page, "Member: Linus", "Move up")
  await expect(members(page)).toHaveText(["Linus", "GraceWeaver"])
  await expect(menu(page, "Member: Linus")).toBeFocused()
  await toggle(page, "Team: Who we are").click()

  await choose(page, "Team: Who we are", "Move up")
  await expect(order(page)).toHaveText([
    /^Team\s*Who we are$/,
    /^Testimonial\s*They answer/,
  ])
  await expect(menu(page, "Team: Who we are")).toBeFocused()
  await choose(page, "Team: Who we are", "Duplicate")
  await expect(order(page)).toHaveText([/^Team/, /^Team/, /^Testimonial/])
  await expect(toggle(page, "Team: Who we are").nth(1)).toBeFocused()
  await expect(progress(page)).toHaveText("Saved")

  const item = (name: string, role: string) => ({
    id: expect.stringMatching(/^teammember_/),
    fields: { name, role, photo: "" },
    translations: {},
  })
  const people = {
    id: expect.stringMatching(/^team_/),
    type: "team",
    locales: null,
    fields: {
      heading: "Who we are",
      members: [item("Linus", ""), item("Grace", "Weaver")],
    },
    translations: {},
  }
  const saved = await stored()
  expect(saved).toEqual([
    people,
    people,
    {
      id: expect.stringMatching(/^testi_/),
      type: "testimonial",
      locales: null,
      fields: { quote: "They answer within the hour.", author: "Ada", photo },
      translations: {},
    },
  ])
  const ids = saved
    .slice(0, 2)
    .flatMap(({ id, fields }) => [id, ...fields.members.map(({ id }) => id)])
  expect(new Set(ids).size).toBe(6)

  await menu(page, "Team: Who we are").nth(1).click()
  await action(page, "Remove").click()
  await expect(prompt(page)).toContainText("Team: Who we are is removed")
  await prompt(page).getByRole("button", { name: "Remove" }).click()
  await expect(order(page)).toHaveText([/^Team/, /^Testimonial/])
  await expect(toggle(page, "Testimonial: They answer.*")).toBeFocused()
  await expect(progress(page)).toHaveText("Saved")
  expect(await stored()).toEqual([saved[0], saved[2]])
  await expect(
    editor(page).frameLocator("iframe").getByText("They answer within the hour.")
  ).toBeVisible()
})

test("a Testimonial and a Team are built with the keyboard", async ({
  page,
  get,
  post,
}) => {
  const { entry } = await post(ENTRIES, about())
  await openAdmin(page, `${PATH}/${entry.id}`)
  const press = async (...keys: string[]) => {
    for (const key of keys) {
      await page.keyboard.press(key)
    }
  }

  await addButton(page).focus()
  await press("Enter")
  await expect(
    drawer(page).getByRole("searchbox", { name: "Search blocks" })
  ).toBeFocused()
  await page.keyboard.type("quote with")
  await expect(drawer(page).getByRole("listitem")).toHaveCount(1)
  await press("Tab", "Enter")
  await expect(field(page, "Quote")).toBeFocused()
  await page.keyboard.type("Lovely linen.")
  await press("Tab")
  await expect(field(page, "Name")).toBeFocused()
  await page.keyboard.type("Ada")
  await press("Tab")
  await expect(button(page, "Add image: Photo")).toBeFocused()

  await addButton(page).focus()
  await press("Enter")
  await expect(
    drawer(page).getByRole("searchbox", { name: "Search blocks" })
  ).toBeFocused()
  await page.keyboard.type("role and")
  await expect(drawer(page).getByRole("listitem")).toHaveCount(1)
  await press("Tab", "Enter")
  await expect(field(page, "Heading")).toBeFocused()
  await press("Tab")
  await expect(button(page, "Add member")).toBeFocused()
  await press("Enter")
  await expect(field(page, "Name").last()).toBeFocused()
  await page.keyboard.type("Grace")
  await button(page, "Add member").focus()
  await press("Enter")
  await expect(field(page, "Name").last()).toBeFocused()
  await page.keyboard.type("Linus")
  await member(page, "Linus").focus()
  await press("Alt+ArrowUp")
  await expect(members(page)).toHaveText(["Linus", "Grace"])
  await expect(member(page, "Linus")).toBeFocused()
  // It has a name, so it is asked for first.
  // It is open, as it was made, so it has its bin.
  await button(page, "Remove Member: Linus").focus()
  await press("Enter")
  await isAsked(page, "Remove this member?")
  await press("Escape")
  await expect(button(page, "Remove Member: Linus")).toBeFocused()

  await toggle(page, "Team: Linus").focus()
  await press("Alt+ArrowUp")
  await expect(order(page)).toHaveText([/^Team/, /^Testimonial/])
  await expect(toggle(page, "Team: Linus")).toBeFocused()
  await menu(page, "Testimonial: Lovely linen.").focus()
  // The first action copies it.
  await press("Enter")
  await expect(action(page, "Duplicate")).toBeFocused()
  await press("Enter")
  await expect(toggle(page, "Testimonial: Lovely linen.").last()).toBeFocused()
  await expect(order(page)).toHaveText([/^Team/, /^Testimonial/, /^Testimonial/])
  await menu(page, "Testimonial: Lovely linen.").last().focus()
  await press("Enter")
  await expect(action(page, "Duplicate")).toBeFocused()
  await press("End")
  await expect(action(page, "Remove")).toBeFocused()
  await press("Enter")
  await isAsked(page, "Remove this block?")
  await press("Tab", "Enter")
  await expect(order(page)).toHaveText([/^Team/, /^Testimonial/])
  await expect(toggle(page, "Testimonial: Lovely linen.")).toBeFocused()
  await expect(progress(page)).toHaveText("Saved")

  const { draft } = (await get(`${ENTRIES}/${entry.id}`)).entry
  expect(draft.blocks.map(({ fields }) => fields)).toMatchObject([
    { members: [{ fields: { name: "Linus" } }, { fields: { name: "Grace" } }] },
    { quote: "Lovely linen.", author: "Ada", photo: "" },
  ])
})

test("both have texts in a language, and say what is missing", async ({
  page,
  get,
  post,
}) => {
  await setLocales(get, post, DE)
  try {
    const { entry } = await post(
      ENTRIES,
      about(testimonial("Lovely linen."), team("Grace"))
    )
    await openAdmin(page, `${PATH}/${entry.id}`)
    await chooseLanguage(page, /^German/)
    // It has the same blocks in the same order.
    await expect(addButton(page)).toHaveCount(0)
    await expect(menu(page, "Team: Who we are")).toHaveCount(0)
    await toggle(page, "Testimonial: Lovely linen.").click()
    await expect(editor(page).getByText("Lovely linen.").last()).toBeVisible()
    await field(page, "Quote").fill("Schönes Leinen.")
    await field(page, "Name").fill("Ada L.")
    await toggle(page, "Testimonial: Schönes Leinen.").click()
    await toggle(page, "Team: Who we are").click()
    await field(page, "Heading").fill("Wir")
    await member(page, "Grace").click()
    await field(page, "Name").fill("Grazia")
    await expect(progress(page)).toHaveText("Saved")

    const { draft } = (await get(`${ENTRIES}/${entry.id}`)).entry
    expect(draft.blocks).toMatchObject([
      {
        translations: {
          [DE]: {
            quote: { value: "Schönes Leinen.", original: "Lovely linen." },
            author: { value: "Ada L.", original: "Ada" },
          },
        },
      },
      {
        fields: {
          members: [
            {
              translations: {
                [DE]: { name: { value: "Grazia", original: "Grace" } },
              },
            },
          ],
        },
        translations: {
          [DE]: { heading: { value: "Wir", original: "Who we are" } },
        },
      },
    ])
  } finally {
    await setLocales(get, post)
  }
})

test("a refused publish leads to what each of them needs", async ({
  page,
  post,
}) => {
  const { entry } = await post(
    ENTRIES,
    about(
      { type: "testimonial", fields: { author: "Ada" } },
      { type: "team" },
      { type: "team", fields: { members: [{ fields: { role: "Weaver" } }] } }
    )
  )
  await openAdmin(page, `${PATH}/${entry.id}`)
  await publishPage(page)
  await expect(problems(page).getByRole("listitem")).toHaveText([
    "Testimonial: add a quote",
    "Team: add a member",
    "Team, Member 1: add a name",
  ])
  const lead = async (name: string, target: Locator) => {
    await problems(page).getByRole("button", { name, exact: true }).click()
    await expect(target).toBeFocused()
  }
  await lead("Testimonial: add a quote", field(page, "Quote"))
  await expect(field(page, "Quote")).toHaveAccessibleDescription("Add a quote")
  await page.keyboard.type("Lovely linen.")
  await toggle(page, "Testimonial: Lovely linen.").click()
  await lead("Team, Member 1: add a name", field(page, "Name"))
  await page.keyboard.type("Grace")
  await lead("Team: add a member", button(page, "Add member").first())
  await page.keyboard.press("Enter")
  await expect(field(page, "Name").first()).toBeFocused()
  await page.keyboard.type("Linus")
  await expect(problems(page)).toBeHidden()
  await publishPage(page)
  await expectLive(page, "About")
})

test("a block of a kind that is gone keeps what is in it, and can be moved and removed", async ({
  page,
  context,
  sql,
  get,
  post,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  const { entry } = await post(
    ENTRIES,
    about(testimonial("First"), testimonial("Old"), testimonial("Last"))
  )
  await changeDraft(sql, entry.id, (blocks) => {
    blocks[1] = {
      ...blocks[1],
      type: "pull_quote",
      fields: { quote: "Old", is_large: true, people: [
        { id: "x_1", fields: { name: "Ada" }, translations: {} },
      ] },
      translations: { [DE]: { quote: { value: "Alt", original: "Old" } } },
    }
  })
  const stored = async () =>
    (await get(`${ENTRIES}/${entry.id}`)).entry.draft.blocks
  const [first, gone, last] = await stored()
  expect(gone.type).toBe("pull_quote")
  await openAdmin(page, `${PATH}/${entry.id}`)

  await expect(order(page)).toHaveText([
    /^Testimonial\s*First$/,
    /^Pull quote\s*No longer in this store$/,
    /^Testimonial\s*Last$/,
  ])
  await expect(toggle(page, "Pull quote")).toHaveAccessibleDescription(
    "1 to fix"
  )
  await toggle(page, "Pull quote").click()
  await expect(
    editor(page).getByText("This store no longer has this kind of block, so")
  ).toBeVisible()
  await expect(kept(page)).toContainText(/Quote\s*Old/)
  await button(page, "Copy Pull quote").click()
  await expect(kept(page).getByRole("status")).toHaveText("Copied: Pull quote")
  expect(await copied(page)).toBe(
    "Quote\nOld\n\nPeople\nName: Ada\n\nIs large\nSwitched on\n\nQuote (de-DE)\nAlt"
  )
  await toggle(page, "Pull quote").click()

  // A copy would be a new one, which the server refuses.
  await menu(page, "Pull quote").click()
  await expect(action(page, "Duplicate")).toBeDisabled()
  await expect(action(page, "Duplicate")).toContainText(
    "This store no longer has this kind of block."
  )
  await action(page, "Move up").click()
  await expect(order(page)).toHaveText([/^Pull quote/, /^Testi/, /^Testi/])
  await expect(menu(page, "Pull quote")).toBeFocused()
  await toggle(page, "Testimonial: Last").click()
  await field(page, "Quote").fill("Changed")
  await toggle(page, "Testimonial: Changed").click()
  await expect(progress(page)).toHaveText("Saved")
  const changed = { ...last, fields: { ...last.fields, quote: "Changed" } }
  expect(await stored()).toEqual([gone, first, changed])

  await publishPage(page)
  await expect(problems(page).getByRole("listitem")).toHaveText([
    "Pull quote: This store no longer has this kind of block. Remove it.",
  ])
  await problems(page).getByRole("button").click()
  await expect(menu(page, "Pull quote")).toBeFocused()
  await page.keyboard.press("Enter")
  await action(page, "Remove").click()
  await expect(prompt(page)).toContainText("Pull quote is removed")
  await prompt(page).getByRole("button", { name: "Remove" }).click()
  await expect(toggle(page, "Testimonial: First")).toBeFocused()
  await expect(problems(page)).toBeHidden()
  await expect(progress(page)).toHaveText("Saved")
  expect(await stored()).toEqual([first, changed])
  await publishPage(page)
  await expectLive(page, "About")
})

test("a field that is gone can be copied and taken out, also of a member", async ({
  page,
  context,
  sql,
  get,
  post,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  await setLocales(get, post, DE)
  try {
    const { entry } = await post(
      ENTRIES,
      about(testimonial("Lovely"), team("Grace"))
    )
    const stored = async () =>
      (await get(`${ENTRIES}/${entry.id}`)).entry.draft.blocks
    const before = await stored()
    await changeDraft(sql, entry.id, (blocks) => {
      Object.assign(blocks[0].fields, { company: "Linen & Co", rating: 5, old: "" })
      blocks[0].translations = {
        [DE]: { company: { value: "Leinen & Co", original: "Linen & Co" } },
      }
      blocks[1].fields.members[0].fields.phone = "123"
    })
    await openAdmin(page, `${PATH}/${entry.id}`)
    await toggle(page, "Testimonial: Lovely").click()
    // They do not stop a publish, so they are nothing to fix.
    await expect(editor(page).getByText(/\d to fix/)).toHaveCount(0)
    await expect(left(page, "Company")).toContainText("Linen & Co")
    await expect(left(page, "Company")).toContainText("Leinen & Co")
    await expect(left(page, "Company")).toHaveAccessibleDescription(
      "This field no longer exists. What is in it stays here, but isn’t published."
    )
    await expect(left(page, "Rating")).toContainText("5")
    await expect(left(page, "Old")).toHaveCount(0)
    await button(page, "Copy Company").click()
    await expect(left(page, "Company").getByRole("status")).toHaveText(
      "Copied: Company"
    )
    expect(await copied(page)).toMatch(
      /^Original\nLinen & Co\n\nGerman.*\nLeinen & Co$/
    )

    // A save leaves it where it is.
    await field(page, "Name").fill("Ada L.")
    await expect(progress(page)).toHaveText("Saved")
    expect((await stored())[0].fields).toMatchObject({
      author: "Ada L.",
      company: "Linen & Co",
      rating: 5,
    })

    await takeOut(page, "Company").focus()
    await page.keyboard.press("Enter")
    await isAsked(page, "Take this out?")
    await page.keyboard.press("Escape")
    await expect(takeOut(page, "Company")).toBeFocused()
    await page.keyboard.press("Enter")
    await prompt(page).getByRole("button", { name: "Take out" }).click()
    await expect(left(page, "Company")).toHaveCount(0)
    // On to the next one, and after the last one to the block's own button.
    await expect(takeOut(page, "Rating")).toBeFocused()
    await page.keyboard.press("Enter")
    await prompt(page).getByRole("button", { name: "Take out" }).click()
    await expect(toggle(page, "Testimonial: Lovely")).toBeFocused()
    await toggle(page, "Testimonial: Lovely").click()

    await toggle(page, "Team: Who we are").click()
    await member(page, "Grace").click()
    await expect(left(page, "Phone")).toContainText("123")
    // A copy has only what a new member can have.
    await choose(page, "Team: Who we are", "Duplicate")
    await takeOut(page, "Phone").click()
    await prompt(page).getByRole("button", { name: "Take out" }).click()
    await expect(member(page, "Grace").first()).toBeFocused()
    await expect(progress(page)).toHaveText("Saved")

    const [quote, people, copy] = await stored()
    expect(quote.fields).toEqual({
      ...before[0].fields,
      author: "Ada L.",
      old: "",
    })
    expect(quote.translations[DE] ?? {}).toEqual({})
    expect(people).toEqual(before[1])
    expect(copy.fields.members[0].fields).toEqual(
      before[1].fields.members[0].fields
    )
    await publishPage(page)
    await expectLive(page, "About")
  } finally {
    await setLocales(get, post)
  }
})

test("a value from when a field was of another kind can be replaced or taken out", async ({
  page,
  sql,
  get,
  post,
}) => {
  const { entry } = await post(
    ENTRIES,
    about(
      testimonial("Lovely"),
      team(),
      team("Grace"),
      { type: "product_grid", fields: { heading: "New" } }
    )
  )
  await changeDraft(sql, entry.id, (blocks) => {
    blocks[0].fields.quote = ["One", "Two"]
    blocks[0].fields.author = true
    blocks[1].fields.members = "Grace and Linus"
    blocks[2].fields.members[0].fields.role = [
      { id: "x_1", fields: { title: "Weaver" }, translations: {} },
    ]
    blocks[3].fields.limit = 999
    blocks[3].fields.source = "newest"
  })
  const stored = async () =>
    (await get(`${ENTRIES}/${entry.id}`)).entry.draft.blocks
  const kinds = await stored()
  await openAdmin(page, `${PATH}/${entry.id}`)
  await expect(toggle(page, "Testimonial")).toHaveAccessibleDescription(
    "2 to fix"
  )
  await toggle(page, "Testimonial").click()
  await expect(kept(page).first()).toContainText("One, Two")
  await expect(kept(page).nth(1)).toContainText("Switched on")
  await expect(field(page, "Quote")).toHaveValue("")
  await expect(field(page, "Quote")).toHaveAccessibleDescription(NO_FIT)

  // Another change leaves them as they are.
  await field(page, "Title").fill("About us")
  await expect(progress(page)).toHaveText("Saved")
  expect(await stored()).toEqual(kinds)

  await publishPage(page)
  await expect(problems(page).getByRole("listitem")).toHaveText([
    `Testimonial, Quote: ${NO_FIT}`,
    `Testimonial, Name: ${NO_FIT}`,
    `Team (Who we are), Members: ${NO_FIT}`,
    `Team (Who we are), Member (Grace), Role: ${NO_FIT}`,
    "Product grid, Products: Choose one of the options in the list.",
    // What it chooses from counts as the first option until one is chosen.
    "Product grid: choose at least one product",
    "Product grid, Limit: This must be a whole number from 1 to 100.",
  ])
  const lead = async (name: RegExp, target: Locator) => {
    await problems(page).getByRole("button", { name }).click()
    await expect(target).toBeFocused()
  }

  // Typing replaces it, and does not stop halfway.
  await lead(/Quote/, field(page, "Quote"))
  await page.keyboard.type("Lovely linen.")
  await expect(field(page, "Quote")).toBeFocused()
  await expect(field(page, "Quote")).toHaveValue("Lovely linen.")
  await expect(kept(page)).toHaveCount(1)
  await takeOut(page, "Name").click()
  await prompt(page).getByRole("button", { name: "Take out" }).click()
  await expect(field(page, "Name")).toBeFocused()
  await expect(kept(page)).toHaveCount(0)
  await toggle(page, "Testimonial: Lovely linen.").click()

  await lead(/Members/, button(page, "Add member"))
  await expect(kept(page)).toContainText("Grace and Linus")
  await takeOut(page, "Members").click()
  await prompt(page).getByRole("button", { name: "Take out" }).click()
  await expect(button(page, "Add member")).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(field(page, "Name").last()).toBeFocused()
  await page.keyboard.type("Linus")
  await toggle(page, "Team: Who we are").first().click()

  await lead(/Role/, field(page, "Role"))
  await expect(kept(page)).toContainText("Title: Weaver")
  await page.keyboard.type("Weaver")
  await toggle(page, "Team: Who we are").nth(1).click()

  await lead(/Limit/, field(page, "Limit"))
  await expect(field(page, "Limit")).toHaveValue("999")
  await field(page, "Limit").fill("4")
  await problems(page).getByRole("button", { name: /option/ }).click()
  await expect(kept(page)).toContainText("newest")
  await expect(takeOut(page, "Products")).toHaveCount(0)
  await editor(page).getByRole("radio", { name: /Chosen products/ }).click()
  await expect(kept(page)).toHaveCount(0)
  await expect(problems(page).getByRole("listitem")).toHaveText([
    "Product grid: choose at least one product",
  ])
  await expect(progress(page)).toHaveText("Saved")
  expect((await stored()).map(({ fields }) => fields)).toMatchObject([
    { quote: "Lovely linen.", author: "" },
    { members: [{ fields: { name: "Linus" } }] },
    { members: [{ fields: { name: "Grace", role: "Weaver" } }] },
    { source: "products", limit: 4 },
  ])
})

test("a copy is without what no longer fits, but with what was just typed", async ({
  page,
  sql,
  get,
  post,
}) => {
  const { entry } = await post(
    ENTRIES,
    about({ type: "product_grid", fields: { heading: "New", limit: 4 } })
  )
  await changeDraft(sql, entry.id, ([grid]) => {
    grid.fields.source = "newest"
  })
  await openAdmin(page, `${PATH}/${entry.id}`)
  await toggle(page, "Product grid: New").click()
  await field(page, "Limit").fill("999")
  await choose(page, "Product grid: New", "Duplicate")

  await expect(kept(page)).toHaveCount(1)
  const limit = field(page, "Limit").last()
  await expect(limit).toHaveValue("999")
  await expect(limit).toHaveAccessibleDescription(/a whole number from 1 to 100/)
  // All but the refused numbers is saved.
  await expect
    .poll(async () =>
      (await get(`${ENTRIES}/${entry.id}`)).entry.draft.blocks.map(
        ({ fields: { source, limit } }) => [source, limit]
      )
    )
    .toEqual([
      ["newest", 4],
      ["products", 8],
    ])
})

test("a number below zero is sent as a number", async ({ page, post }) => {
  // No block here has such a field, so the server does not take it.
  await page.route("**/admin/content/definitions", async (route) => {
    const answer = await route.fetch()
    const json = await answer.json()
    const grid = json.block_types.find(({ type }) => type === "product_grid")
    grid.fields.find(({ name }) => name === "limit").min = -10
    await route.fulfill({ response: answer, json })
  })
  const { entry } = await post(
    ENTRIES,
    about({ type: "product_grid", fields: { heading: "New", limit: 4 } })
  )
  await openAdmin(page, `${PATH}/${entry.id}`)
  await toggle(page, "Product grid: New").click()
  await expect(field(page, "Limit")).toHaveAttribute("inputmode", "text")
  const sent = page.waitForRequest(
    (request) =>
      request.method() === "POST" &&
      request.url().endsWith(`${ENTRIES}/${entry.id}`)
  )
  await field(page, "Limit").fill("-5")
  expect((await sent).postDataJSON().blocks[0].fields.limit).toBe(-5)
})

test("a translation that no longer fits is where it can be settled", async ({
  page,
  sql,
  get,
  post,
}) => {
  await setLocales(get, post, DE)
  try {
    const { entry } = await post(
      ENTRIES,
      about(
        { type: "rich_text" },
        { type: "product_grid", fields: { heading: "New" } }
      )
    )
    const texts = { value: "Vier", original: "Four" }
    await changeDraft(sql, entry.id, (blocks) => {
      blocks[0].fields.content = "Since 1990"
      blocks[0].translations = {
        [DE]: { content: { value: "Seit 1990", original: "Since 1990" } },
      }
      blocks[1].fields.heading = ""
      blocks[1].translations = { [DE]: { limit: texts } }
    })
    await openAdmin(page, `${PATH}/${entry.id}`)
    // Its translation is told of in its language.
    await expect(
      toggle(page, "Rich text")
    ).toHaveAccessibleDescription("1 to fix")
    await toggle(page, "Rich text").click()
    await expect(kept(page)).toContainText("Since 1990")
    await toggle(page, "Rich text").click()

    await publishPage(page)
    await expect(problems(page).getByRole("listitem")).toContainText([
      `Rich text, Text: ${NO_FIT}`,
      /^Product grid: choose at least one product/,
      /^Product grid, Limit \(German.*\): This is the same in every language now. Take out the translations.$/,
      /^Rich text, Text \(German.*\): What it has now/,
    ])
    await problems(page).getByRole("button", { name: /Limit/ }).click()
    await expect(takeOut(page, "Limit")).toBeFocused()
    await expect(left(page, "Limit")).toContainText("Vier")
    await page.keyboard.press("Enter")
    await prompt(page).getByRole("button", { name: "Take out" }).click()
    await expect(left(page, "Limit")).toHaveCount(0)
    await expect(problems(page).getByRole("listitem")).toHaveCount(3)

    await problems(page).getByRole("button", { name: /Text \(German/ }).click()
    const box = editor(page).getByRole("textbox", { name: "Text", exact: true })
    await expect(box).toBeFocused()
    await expect(kept(page)).toContainText("Seit 1990")
    await page.keyboard.type("Seit 1990")
    await expect(kept(page)).toHaveCount(0)
    await expect(problems(page).getByRole("listitem")).toHaveCount(2)
    await expect(progress(page)).toHaveText("Saved")
    const [text, grid] = (await get(`${ENTRIES}/${entry.id}`)).entry.draft.blocks
    expect(JSON.parse(text.translations[DE].content.value).type).toBe("doc")
    expect(grid.translations[DE] ?? {}).toEqual({})
  } finally {
    await setLocales(get, post)
  }
})

test("the list of unsaved changes names what was taken out", async ({
  page,
  request,
  sql,
  get,
  post,
}) => {
  const { entry } = await post(
    ENTRIES,
    about(testimonial("Lovely"), team("Grace"))
  )
  await changeDraft(sql, entry.id, (blocks) => {
    blocks[0].fields.company = "Linen & Co"
    blocks[0].fields.author = true
    blocks[1].fields.members[0].fields.phone = "123"
  })
  const { draft } = (await get(`${ENTRIES}/${entry.id}`)).entry
  await openAdmin(page, `${PATH}/${entry.id}`)
  await toggle(page, "Testimonial: Lovely").click()
  await answerOf(
    request.post(`${ENTRIES}/${entry.id}`, {
      data: { revision: draft.revision, title: "Theirs" },
      headers: await addUser(request, "Jane", "Doe"),
    })
  )

  // The refusal comes once all of it is changed.
  const changes = await holdChanges(page)
  await takeOut(page, "Company").click()
  await prompt(page).getByRole("button", { name: "Take out" }).click()
  await field(page, "Name").fill("Ada")
  await toggle(page, "Testimonial: Lovely").click()
  await toggle(page, "Team: Who we are").click()
  await member(page, "Grace").click()
  await takeOut(page, "Phone").click()
  await prompt(page).getByRole("button", { name: "Take out" }).click()
  await changes.letOneThrough()
  await expect(changesDialog(page).getByRole("listitem")).toHaveText([
    /^Testimonial, Name\s*Ada/,
    /^Testimonial, Company\s*Taken out$/,
    /^Team, Member \(Grace\), Phone\s*Taken out$/,
  ])
})

test("a block that is switched off is not offered, and works where it is", async ({
  page,
  post,
}) => {
  const off = new Set(["testimonial"])
  let types: string[] = []
  await page.route("**/admin/content/definitions", async (route) => {
    const answer = await route.fetch()
    const definitions = await answer.json()
    for (const block of definitions.block_types) {
      block.is_enabled = !off.has(block.type)
    }
    types = definitions.block_types.map(({ type }) => type)
    await route.fulfill({ response: answer, json: definitions })
  })
  const { entry } = await post(
    ENTRIES,
    about(testimonial("Lovely"), team("Grace"))
  )
  await openAdmin(page, `${PATH}/${entry.id}`)
  await addButton(page).click()
  await expect(
    drawer(page)
      .getByRole("region", { name: "Your blocks" })
      .getByRole("listitem")
  ).toHaveText([/^Team/])
  await expect(
    drawer(page).getByRole("searchbox", { name: "Search blocks" })
  ).toBeFocused()
  await page.keyboard.press("Escape")

  await menu(page, "Testimonial: Lovely").click()
  await expect(action(page, "Duplicate")).toBeDisabled()
  await expect(action(page, "Duplicate")).toContainText(
    "This kind of block is switched off in this store."
  )
  await action(page, "Move down").click()
  await expect(order(page)).toHaveText([/^Team/, /^Testimonial/])
  await toggle(page, "Testimonial: Lovely").click()
  await field(page, "Quote").fill("Lovelier")
  await expect(progress(page)).toHaveText("Saved")
  await publishPage(page)
  await expectLive(page, "About")

  types.forEach((type) => off.add(type))
  await page.reload()
  await addButton(page).click()
  await expect(drawer(page)).toContainText("There are no blocks to add.")
})

test("all of it fits a phone, and can be hit with a finger", async ({
  page,
  sql,
  post,
}) => {
  await page.setViewportSize(PHONE)
  const { entry } = await post(
    ENTRIES,
    about(testimonial("Lovely"), testimonial("Old"), team("Grace"))
  )
  await changeDraft(sql, entry.id, (blocks) => {
    blocks[0].fields.company = "Donaudampfschifffahrtsgesellschaft".repeat(4)
    blocks[0].fields.author = true
    blocks[1].type = "pull_quote"
    blocks[2].fields.members[0].fields.phone = "123"
  })
  await openAdmin(page, `${PATH}/${entry.id}`)
  await expect(order(page).nth(1)).toContainText("No longer in this store")
  await toggle(page, "Testimonial: Lovely").click()
  await toggle(page, "Pull quote").click()
  await toggle(page, "Team: Who we are").click()
  await member(page, "Grace").click()
  for (const name of [
    "Copy Company",
    "Take out: Company",
    "Take out: Name",
    "Copy Pull quote",
    "Take out: Phone",
    "Add member",
  ]) {
    expect(await tapHeight(button(page, name)), name).toBeGreaterThanOrEqual(44)
  }
  const body = editor(page).locator(".sfs-editor-body")
  expect(
    await body.evaluate((element) => element.scrollWidth - element.clientWidth)
  ).toBeLessThanOrEqual(0)

  await addButton(page).click()
  const own = drawer(page).getByRole("region", { name: "Your blocks" })
  await own.getByRole("button", { name: "Team" }).scrollIntoViewIfNeeded()
  await own.getByRole("button", { name: "Team" }).click()
  await expect(field(page, "Heading").last()).toBeFocused()
})
