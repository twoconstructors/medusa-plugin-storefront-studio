/** Choosing what the link of a button leads to. */
import type { Page } from "@playwright/test"
import { makePost } from "./blog"
import { button, editor, ENTRIES, expectLive, field, PATH, progress, publishPage, publishSummary, startingWith, tapHeight, toggle, watchChanges } from "./editor"
import { test } from "./products"
import { expect, openAdmin, PHONE, setLocales } from "./test"

const DE = "de-DE"

const drawer = (page: Page) =>
  page.getByRole("dialog", { name: /^(Choose a|Edit) link$/ })
const inDrawer = (page: Page, name: string | RegExp) =>
  drawer(page).getByRole("button", {
    name: typeof name === "string" ? startingWith(name) : name,
  })
const kinds = (page: Page) =>
  drawer(page).getByRole("combobox", { name: "Links to" })
const chooseKind = async (page: Page, name: string) => {
  await kinds(page).click()
  await page.getByRole("option", { name, exact: true }).click()
}
/** What there is to choose in the drawer, and the search above it. */
const choices = (page: Page, kind: string) =>
  drawer(page).getByRole("list", { name: kind, exact: true })
const search = (page: Page) => drawer(page).getByRole("searchbox")
const choose = async (page: Page, kind: string, title: string) => {
  await search(page).fill(title)
  await expect(choices(page, kind).getByRole("button")).toHaveCount(1)
  await inDrawer(page, title).click()
  await expect(inDrawer(page, title)).toHaveAttribute("aria-pressed", "true")
}
const openButton = (page: Page) =>
  button(page, "Choose what it leads to: Button link")
const editButton = (page: Page) => button(page, "Edit: Button link")
/** What the field shows: the name and the kind of what was chosen. */
const card = (page: Page) => editor(page).locator(".sfs-link-card")

const callToAction = (link: string, more: object = {}) => ({
  type: "call_to_action",
  fields: { heading: "Look", button_label: "Go", button_link: link },
  ...more,
})
const pageWith = (block: object, more: object = {}) => ({
  type: "page",
  title: "Start",
  slug: "start",
  blocks: [block],
  ...more,
})

// Also after a test that failed.
test.afterEach(({ get, post }) => setLocales(get, post))

test("a page, a product, a collection, a category or an address is chosen", async ({
  page,
  get,
  post,
  remove,
  makeProducts,
  makeCollection,
}) => {
  const about = (
    await post(ENTRIES, { type: "page", title: "About us", slug: "about" })
  ).entry
  const [towel] = await makeProducts("Towel")
  const linen = await makeCollection("Linen")
  const { product_category: bath } = await post("/admin/product-categories", {
    name: "Bath",
    is_active: true,
  })
  await post(ENTRIES, { type: "page", title: "", slug: "" })
  const { entry } = await post(ENTRIES, pageWith(callToAction("")))
  const stored = async () =>
    (await get(`${ENTRIES}/${entry.id}`)).entry.draft.blocks[0].fields
      .button_link
  await openAdmin(page, `${PATH}/${entry.id}`)
  await toggle(page, "Call to action: Look").click()

  await openButton(page).click()
  await expect(kinds(page)).toBeFocused()
  await expect(kinds(page)).toHaveText("Page")
  await expect(inDrawer(page, "Save")).toHaveAttribute("aria-disabled", "true")
  await expect(inDrawer(page, "Save")).toHaveAccessibleDescription(
    "Choose a page."
  )
  // One of the drafts has no title.
  await expect(choices(page, "Page")).toContainText("Untitled")
  await choose(page, "Page", "About us")
  await expect(inDrawer(page, "About us")).toHaveAccessibleName(
    "About us Not published, so visitors don’t see it yet Draft"
  )
  await expect(choices(page, "Page")).toContainText("Draft")
  await inDrawer(page, "Save").click()
  await expect(drawer(page)).toBeHidden()
  await expect(card(page)).toHaveText("About usPage")
  await expect(editButton(page)).toBeFocused()
  await expect(editButton(page)).toHaveAccessibleDescription(/About us/)
  await expect(
    editor(page).getByText("Hidden: the page is not published")
  ).toBeVisible()
  await expect(progress(page)).toHaveText("Saved")
  expect(await stored()).toBe(`page:${about.id}`)

  for (const [kind, title, link, address] of [
    ["Product", "Towel", `product:${towel}`, undefined],
    ["Collection", "Linen", `collection:${linen}`, "/collections/linen"],
    ["Product category", "Bath", `category:${bath.id}`, "/categories/bath"],
  ] as const) {
    await editButton(page).click()
    await chooseKind(page, kind)
    await choose(page, kind, title)
    await expect(inDrawer(page, title)).toHaveAccessibleName(
      `${title} ${address ?? "Hidden: the product is in no sales channel"}`
    )
    await inDrawer(page, "Save").click()
    await expect(card(page)).toHaveText(`${title}${kind}`)
    await expect(progress(page)).toHaveText("Saved")
    expect(await stored()).toBe(link)
  }

  // What was chosen for another kind is still there, and an address is checked.
  await editButton(page).click()
  await expect(kinds(page)).toHaveText("Product category")
  await chooseKind(page, "Web address")
  const address = drawer(page).getByRole("textbox", { name: "Web address" })
  await address.fill("example.com")
  await address.press("Enter")
  await expect(address).toHaveAccessibleDescription(/^Start the link with/)
  await chooseKind(page, "Product category")
  await expect(inDrawer(page, "Bath")).toHaveAttribute("aria-pressed", "true")
  await chooseKind(page, "Web address")
  await address.fill("https://example.com")
  await address.press("Enter")
  await expect(field(page, "Button link")).toHaveValue("https://example.com")
  await expect(field(page, "Button link")).toBeFocused()
  await expect(progress(page)).toHaveText("Saved")

  // Each choice is one change to undo.
  await button(page, "Undo").click()
  await expect(card(page)).toHaveText("BathProduct category")
  await button(page, "Undo").click()
  await expect(card(page)).toHaveText("LinenCollection")
  await button(page, "Redo").click()
  await expect(card(page)).toHaveText("BathProduct category")

  await editButton(page).click()
  await inDrawer(page, "Remove link").click()
  await expect(field(page, "Button link")).toHaveValue("")
  await expect(field(page, "Button link")).toBeFocused()
  await expect(progress(page)).toHaveText("Saved")
  expect(await stored()).toBe("")
  await remove(`/admin/product-categories/${bath.id}`)
})

test("a drawer that is cancelled changes nothing", async ({ page, post }) => {
  const { entry } = await post(ENTRIES, pageWith(callToAction("/about")))
  await openAdmin(page, `${PATH}/${entry.id}`)
  await toggle(page, "Call to action: Look").click()
  const sent = watchChanges(page)
  for (const leave of [
    () => inDrawer(page, "Cancel").click(),
    () => page.keyboard.press("Escape"),
  ]) {
    await openButton(page).click()
    await expect(kinds(page)).toHaveText("Web address")
    await drawer(page).getByRole("textbox").fill("/other")
    await leave()
    await expect(drawer(page)).toBeHidden()
    await expect(field(page, "Button link")).toHaveValue("/about")
    await expect(field(page, "Button link")).toBeFocused()
  }
  await page.waitForTimeout(1_000)
  expect(sent).toEqual([])
})

test("a target that is deleted keeps its place, and stops a publish", async ({
  page,
  post,
  remove,
}) => {
  const { entry: about } = await post(ENTRIES, {
    type: "page",
    title: "About us",
    slug: "about",
  })
  const { entry } = await post(
    ENTRIES,
    pageWith(callToAction(`page:${about.id}`))
  )
  await openAdmin(page, `${PATH}/${entry.id}`)
  await toggle(page, "Call to action: Look").click()
  await expect(card(page)).toHaveText("About usPage")

  await remove(`${ENTRIES}/${about.id}`)
  await publishPage(page)
  const problems = editor(page).getByRole("region", {
    name: "Fix 1 thing to publish",
  })
  const text =
    "This page doesn’t exist any more. Choose something else, or remove the link."
  await expect(problems).toContainText(text)
  await problems.getByRole("button").first().click()
  await expect(editButton(page)).toBeFocused()
  await expect(editButton(page)).toHaveAccessibleDescription(new RegExp(text))
  await expect(card(page)).toHaveText("About us (deleted)Page")

  await page.reload()
  await toggle(page, "Call to action: Look").click()
  await expect(card(page)).toHaveText("Deleted pagePage")
  await editButton(page).click()
  await expect(inDrawer(page, "Deleted page")).toHaveAccessibleName(
    "Deleted page This page doesn’t exist any more"
  )
  await inDrawer(page, "Remove link").click()
  await field(page, "Button link").fill("/contact")
  await publishPage(page)
  await expectLive(page, "Start")
})

test("names that cannot be read never change the link", async ({
  page,
  get,
  post,
}) => {
  const { entry } = await post(
    ENTRIES,
    pageWith(callToAction("product:prod_1"))
  )
  let isOffline = true
  await page.route("**/admin/content/links**", (route) =>
    isOffline
      ? route.abort()
      : // As for a role that may not read products.
        route.fulfill({
          json: {
            links: [
              {
                link: "product:prod_1",
                kind: "product",
                status: "not_allowed",
                name: null,
                url: null,
                sales_channel_ids: null,
                locales: {},
              },
            ],
          },
        })
  )
  await openAdmin(page, `${PATH}/${entry.id}`)
  await toggle(page, "Call to action: Look").click()
  await expect(card(page)).toHaveText("Unknown productProduct")
  await expect(
    editor(page).getByText("names of what the links lead to could not")
  ).toBeVisible()
  isOffline = false
  await button(page, "Try again").click()
  await expect(
    editor(page).getByText("Your role may not see what this leads to")
  ).toBeVisible()
  await expect(editButton(page)).toBeFocused()
  await field(page, "Heading").fill("Look here")
  await expect(progress(page)).toHaveText("Saved")
  const { draft } = (await get(`${ENTRIES}/${entry.id}`)).entry
  expect(draft.blocks[0].fields).toMatchObject({
    heading: "Look here",
    button_link: "product:prod_1",
  })
})

test("a language has the same link, or one of its own", async ({
  page,
  get,
  post,
  makeCollection,
}) => {
  await setLocales(get, post, DE)
  const linen = await makeCollection("Linen")
  const leinen = await makeCollection("Leinen")
  const { entry } = await post(
    ENTRIES,
    pageWith(callToAction(`collection:${linen}`), {
      translations: { [DE]: { is_enabled: true } },
    })
  )
  const { draft } = (await get(`${ENTRIES}/${entry.id}`)).entry
  await post(`${ENTRIES}/${entry.id}/publish`, { revision: draft.revision })
  await openAdmin(page, `${PATH}/${entry.id}`)
  await editor(page).getByRole("combobox", { name: "Language" }).click()
  await page.getByRole("option", { name: /German/ }).click()
  await toggle(page, "Call to action: Look").click()
  await expect(editor(page).getByText(/^Linen, same as in/)).toBeVisible()

  await button(page, "Change Button link").click()
  await expect(field(page, "Button link")).toBeFocused()
  await openButton(page).click()
  await chooseKind(page, "Collection")
  await choose(page, "Collection", "Leinen")
  await inDrawer(page, "Save").click()
  await expect(card(page)).toHaveText("LeinenCollection")
  await expect(progress(page)).toHaveText("Saved")
  const { blocks } = (await get(`${ENTRIES}/${entry.id}`)).entry.draft
  expect(blocks[0].translations[DE].button_link.value).toBe(
    `collection:${leinen}`
  )

  await button(page, "Publish").click()
  await expect(
    page.getByRole("dialog", { name: /^Publish / })
  ).toContainText("Button link changed")
  await publishSummary(page)
  await expectLive(page, "Start")
})

test("a post is chosen by its picture, and one that is far down stays in sight", async ({
  page,
  post,
}) => {
  const ids: string[] = []
  // More than the list loads at once.
  for (let number = 10; number < 32; number++) {
    ids.push(await makePost(post, `Post ${number}`, { isLive: number === 31 }))
  }
  const { entry } = await post(
    ENTRIES,
    pageWith(callToAction(`post:${ids.at(-1)}`))
  )
  await openAdmin(page, `${PATH}/${entry.id}`)
  await toggle(page, "Call to action: Look").click()
  await editButton(page).click()
  const options = choices(page, "Post").getByRole("button")
  await expect(options).toHaveCount(21)
  await expect(options.first()).toHaveAccessibleName("Post 31 /blog/post-31")
  await expect(options.first()).toHaveAttribute("aria-pressed", "true")
  // Two are not loaded, and one of them is the chosen one.
  await expect(drawer(page)).toContainText("1 more. Search for its name.")
  await expect(drawer(page)).toContainText("The link follows the post")
  await expect(options.first().locator(".sfs-entry-picture")).toBeVisible()
  await options.nth(3).click()
  await expect(options.nth(2)).toHaveAttribute("aria-pressed", "true")
  await expect(options).toHaveCount(20)
})

test("the keyboard and a phone reach all of it", async ({ page, post }) => {
  await post(ENTRIES, { type: "page", title: "About us", slug: "about" })
  await post(ENTRIES, { type: "page", title: "Contact", slug: "contact" })
  const { entry } = await post(ENTRIES, pageWith(callToAction("")))
  await page.setViewportSize(PHONE)
  await openAdmin(page, `${PATH}/${entry.id}`)
  await toggle(page, "Call to action: Look").click()
  expect(await tapHeight(openButton(page))).toBeGreaterThanOrEqual(44)

  await openButton(page).focus()
  await page.keyboard.press("Enter")
  await expect(kinds(page)).toBeFocused()
  await page.keyboard.press("Tab")
  await expect(search(page)).toBeFocused()
  const options = choices(page, "Page").getByRole("button")
  await expect(options).toHaveText([/^About us/, /^Contact/, /^Start/])
  await page.keyboard.type("cont")
  await expect(options).toHaveText([/^Contact/])
  // It searches, and neither saves nor closes the drawer.
  await page.keyboard.press("Enter")
  await expect(search(page)).toBeFocused()
  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("Enter")
  await expect(inDrawer(page, "Contact")).toBeFocused()
  await expect(inDrawer(page, "Contact")).toHaveAttribute("aria-pressed", "true")
  for (const name of ["Contact", "Cancel", "Save"]) {
    const target = inDrawer(page, name)
    expect(await tapHeight(target)).toBeGreaterThanOrEqual(44)
    const box = (await target.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width)
  }
  await inDrawer(page, "Save").focus()
  await page.keyboard.press("Enter")
  await expect(card(page)).toHaveText("ContactPage")
  await expect(editButton(page)).toBeFocused()
  expect(await tapHeight(editButton(page))).toBeGreaterThanOrEqual(44)
  const box = (await card(page).boundingBox())!
  expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width)
})
