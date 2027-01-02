import type { Page } from "@playwright/test"
import { expect, fillLogin, openAdmin, PHONE, test } from "./test"

const LIST = "**/admin/content/entries?*"
const SECTIONS = [
  "Pages",
  "Menus",
  "Redirects",
  "Media",
  "Form messages",
  "Posts",
  "Categories",
  "Product descriptions",
  "Shop locations",
  "Site settings",
]

const medusaMenu = (page: Page) =>
  page.getByRole("complementary").getByRole("link", { name: "Storefront" })
const ourMenu = (page: Page) =>
  page.getByRole("navigation", { name: "Storefront" })
const selector = (page: Page) =>
  page.getByRole("combobox", { name: "Storefront section" })
/** On a phone, in place of the selector. */
const sectionButton = (page: Page) =>
  page.getByRole("button", { name: /^Storefront section: / })
const rows = (page: Page) => page.locator("tbody").getByRole("row")
const columns = (page: Page) => page.getByRole("columnheader")

test("signing in leads to the screen that was asked for", async ({ page }) => {
  await page.goto("/app/storefront/menus")
  await expect(page).toHaveURL(/\/app\/login/)
  await fillLogin(page)
  await expect(page).toHaveURL(/\/app\/storefront\/menus$/)
  await expect(
    page.getByRole("heading", { name: "Menus", exact: true })
  ).toBeVisible()
})

test("the menu item leads to the pages", async ({ page }) => {
  // On Medusa's own screen, which opens its list of orders.
  await page.goto("/app/login")
  await fillLogin(page)
  await expect(page).toHaveURL(/\/app\/orders$/)

  await medusaMenu(page).click()

  await expect(page).toHaveURL(/\/app\/storefront\/pages$/)
  await expect(page).toHaveTitle("Pages - Medusa")
  await expect(
    page.getByRole("heading", { name: "Pages", exact: true })
  ).toBeVisible()
  await expect(medusaMenu(page)).toHaveAttribute("aria-current", "page")
  await expect(ourMenu(page).getByRole("link")).toHaveText(SECTIONS)
  await expect(ourMenu(page).getByRole("paragraph")).toHaveText([
    "Website",
    "Pages",
    "Menus",
    "Redirects",
    "Media",
    "Form messages",
    "Blog",
    "Posts",
    "Categories",
    "Store",
    "Product descriptions",
    "Your content",
    "Shop locations",
    "Configuration",
    "Site settings",
  ])
  await expect(
    ourMenu(page).getByRole("link", { name: "Pages" })
  ).toHaveAttribute("aria-current", "page")
  await expect(selector(page)).toBeHidden()

  // The redirect is not a step of its own for the back button.
  await page.goBack()
  await expect(page).toHaveURL(/\/app\/orders$/)
})

test("a store without pages says so, with one way to create the first", async ({
  page,
  post,
}) => {
  await openAdmin(page, "/storefront/pages")

  const title = page.getByRole("heading", { name: "No pages yet" })
  await expect(title).toBeVisible()
  await expect(
    page.getByText(
      "Create your homepage first. You can preview it before anyone else sees it."
    )
  ).toBeVisible()
  await expect(page.getByRole("table")).toBeHidden()
  await expect(page.getByRole("link", { name: /^Create/ })).toHaveText([
    "Create page",
  ])
  // As drawn: the room above and below, and the icon.
  const place = page.locator(".sfs-no-pages")
  const icon = (await place.locator("> svg").boundingBox())!
  const { y, height } = (await place.boundingBox())!
  // With the line above it.
  expect(icon).toMatchObject({ y: y + 97, width: 20, height: 20 })
  expect(height).toBe(331)

  await post("/admin/content/entries", { type: "page", title: "Home" })
  await page.reload()
  await expect(rows(page)).toHaveCount(1)
  await expect(page.getByRole("link", { name: /^Create/ })).toHaveText([
    "Create",
  ])
})

test("a page shows its draft, its status and when it was edited", async ({
  page,
  post,
}) => {
  const create = async (body: object) =>
    (await post("/admin/content/entries", { type: "page", ...body })).entry.id
  await create({})
  const live = await create({ title: "Contact", slug: "contact" })
  await post(`/admin/content/entries/${live}/publish`, { revision: 1 })
  const changed = await create({ title: "About", slug: "about" })
  await post(`/admin/content/entries/${changed}/publish`, { revision: 1 })
  await post(`/admin/content/entries/${changed}`, {
    revision: 1,
    title: "About us",
    slug: "about-us",
  })
  const today = /^Today, \d\d:\d\d$/

  await openAdmin(page, "/storefront/pages")

  // The last edited first. With one sales channel, there is no column for them.
  await expect(columns(page)).toHaveText([
    "Title",
    "Address",
    "Status",
    "Edited",
    "Actions",
  ])
  for (const [index, cells] of [
    ["About us", "/about-us", "Unpublished changes", today, ""],
    ["Contact", "/contact", "Published", today, ""],
    ["Untitled", "-", "Draft", today, ""],
  ].entries()) {
    await expect(rows(page).nth(index).getByRole("cell")).toHaveText(cells, {
      useInnerText: true,
    })
  }
  await expect(rows(page)).toHaveCount(3)
})

test("the time of an edit has as much of the date as it needs", async ({
  page,
  post,
}) => {
  const dates = [
    new Date(2026, 11, 23, 14, 20),
    new Date(2026, 11, 18, 9, 12),
    new Date(2025, 11, 18, 9, 12),
  ]
  for (const _ of dates) {
    await post("/admin/content/entries", { type: "page" })
  }
  await page.clock.setFixedTime(new Date(2026, 11, 23, 14, 30))
  await page.route(LIST, async (route) => {
    const answer = await route.fetch()
    const json = await answer.json()
    for (const [index, date] of dates.entries()) {
      json.entries[index].draft.saved_at = date.toISOString()
    }
    await route.fulfill({ response: answer, json })
  })

  await openAdmin(page, "/storefront/pages")

  await expect(page.getByRole("time")).toHaveText([
    "Today, 14:20",
    "18 Dec, 09:12",
    "18 Dec 2025, 09:12",
  ])
})

test("a store with several sales channels shows them", async ({
  page,
  post,
}) => {
  const ids: string[] = []
  for (const name of ["Shop & Co", "Web", "Wholesale"]) {
    const { sales_channel } = await post("/admin/sales-channels", { name })
    ids.push(sales_channel.id)
  }
  for (const [title, sales_channel_ids] of [
    ["D", []],
    ["C", ids],
    ["B", ids.slice(0, 2)],
    ["A", null],
  ]) {
    await post("/admin/content/entries", {
      type: "page",
      title,
      sales_channel_ids,
    })
  }

  await openAdmin(page, "/storefront/pages")

  await expect(columns(page).nth(3)).toHaveText("Channels")
  for (const [index, text] of [
    "All channels",
    "Shop & Co, Web",
    "Shop & Co, Web + 1 more",
    "None",
  ].entries()) {
    await expect(rows(page).nth(index).getByRole("cell").nth(3)).toHaveText(
      text
    )
  }
})

test("a sales channel added meanwhile is seen without a reload", async ({
  page,
  post,
}) => {
  await post("/admin/content/entries", { type: "page", title: "About us" })
  await openAdmin(page, "/storefront/pages")
  await expect(columns(page)).toHaveCount(5)

  await page.getByRole("link", { name: "Orders" }).click()
  await expect(page).toHaveURL(/\/app\/orders$/)
  await post("/admin/sales-channels", { name: "Web" })
  await medusaMenu(page).click()

  await expect(columns(page).nth(3)).toHaveText("Channels")
})

test("a long list has pages, which the address keeps", async ({
  page,
  post,
}) => {
  for (let number = 1; number <= 21; number++) {
    await post("/admin/content/entries", {
      type: "page",
      title: `Page ${number}`,
    })
  }

  await openAdmin(page, "/storefront/pages")

  await expect(rows(page)).toHaveCount(20)
  await expect(page.getByRole("button", { name: "Prev" })).toBeDisabled()
  await page.getByRole("button", { name: "Next" }).click()
  await expect(rows(page)).toHaveCount(1)
  await expect(rows(page)).toContainText("Page 1")
  await expect(page).toHaveURL(/\?offset=20$/)
  await expect(page.getByRole("button", { name: "Next" })).toBeDisabled()

  await page.reload()
  await expect(rows(page)).toHaveCount(1)
  await page.goBack()
  await expect(rows(page)).toHaveCount(20)

  // An old link to a page that is gone.
  await page.goto("/app/storefront/pages?offset=400")
  await expect(rows(page)).toHaveCount(1)
  await expect(page).toHaveURL(/\?offset=20$/)
})

test("a list that fails to load can be loaded again", async ({
  page,
  post,
}) => {
  await post("/admin/content/entries", { type: "page", title: "About us" })
  await page.route(LIST, (route) => route.fulfill({ status: 500, json: {} }))

  await openAdmin(page, "/storefront/pages")

  const alert = page.getByRole("alert")
  await expect(alert).toContainText("The pages could not be loaded")
  await expect(alert).toContainText("Check your connection and try again.")
  await page.unroute(LIST)
  await page.getByRole("button", { name: "Try again" }).click()
  await expect(rows(page)).toContainText(["About us"])
  await expect(alert).toBeHidden()
})

test("a list that the server refuses says why", async ({ page }) => {
  await page.route(LIST, (route) =>
    route.fulfill({ status: 403, json: { type: "forbidden", message: "No" } })
  )

  await openAdmin(page, "/storefront/pages")

  const alert = page.getByRole("alert")
  await expect(alert).toContainText("Your role in Medusa may not do this.")
  await expect(alert).not.toContainText("Check your connection")
})

test("on a small laptop, the menu is a selector", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 800 })
  await openAdmin(page, "/storefront/pages")

  await expect(selector(page)).toHaveText("Pages")
  await expect(ourMenu(page)).toBeHidden()
  await expect(sectionButton(page)).toBeHidden()

  await selector(page).click()
  await page.getByRole("option", { name: "Media" }).click()
  await expect(page).toHaveURL(/\/app\/storefront\/media$/)
  await expect(selector(page)).toHaveText("Media")

  await selector(page).click()
  await page.getByRole("option", { name: "Product descriptions" }).click()
  await expect(page).toHaveURL(/\/app\/storefront\/products$/)
  await expect(selector(page)).toHaveText("Product descriptions")
})

test("the list has the sizes that were drawn", async ({ page, post }) => {
  await post("/admin/content/entries", { type: "page", title: "Home" })
  await post("/admin/content/entries", { type: "page", title: "About us" })
  await openAdmin(page, "/storefront/pages")
  await expect(rows(page)).toHaveCount(2)

  const heights = () =>
    page
      .getByRole("row")
      .evaluateAll((all) =>
        all.map((one) => Math.round(one.getBoundingClientRect().height))
      )
  expect(await heights()).toEqual([54, 57, 57])

  await page.setViewportSize(PHONE)
  await expect(columns(page)).toHaveCount(0)
  expect(await heights()).toEqual([71, 71])
  expect((await sectionButton(page).boundingBox())!.height).toBe(44)
  const create = page.getByRole("link", { name: "Create" })
  expect((await create.boundingBox())!.height).toBe(36)
  // With one page of the list, there is nothing below it.
  await expect(page.getByRole("button", { name: "Next" })).toBeHidden()
})

test("on a phone, the menu is a sheet and a row is short", async ({
  page,
  post,
}) => {
  await post("/admin/sales-channels", { name: "Web" })
  for (let number = 1; number <= 21; number++) {
    await post("/admin/content/entries", {
      type: "page",
      title: `A title that is much too long for the width of any phone ${number}`,
      slug: `about-us-${number}`,
    })
  }
  await page.setViewportSize(PHONE)

  await openAdmin(page, "/storefront/pages?offset=20")

  await expect(sectionButton(page)).toHaveText("Pages")
  await expect(ourMenu(page)).toBeHidden()
  await expect(selector(page)).toBeHidden()
  // The status is below the title, so there are no columns to name.
  await expect(columns(page)).toHaveCount(0)
  await expect(rows(page).getByRole("cell")).toHaveText(
    [/^A title[^\n]+\s+Draft$/, ""],
    { useInnerText: true }
  )
  // Nothing is wider than the screen.
  const table = await page.getByRole("table").boundingBox()
  expect(table!.x + table!.width).toBeLessThanOrEqual(PHONE.width)
  // Each text below the list is on one line, and as wide as the list at most.
  const count = page.getByText("21 of 21 results", { exact: true })
  const pages = page.getByText("2 of 2 pages", { exact: true })
  const next = page.getByRole("button", { name: "Next" })
  for (const part of [count, pages, next]) {
    const box = (await part.boundingBox())!
    expect(box.height).toBeLessThanOrEqual(32)
    expect(box.x).toBeGreaterThanOrEqual(table!.x)
    expect(box.x + box.width).toBeLessThanOrEqual(table!.x + table!.width)
  }
  const lineHeight = (await count.boundingBox())!.height
  expect(lineHeight).toBeLessThanOrEqual(20)
  expect((await pages.boundingBox())!.height).toBe(lineHeight)

  // With the keyboard, and closed without choosing.
  const sheet = page.getByRole("dialog", { name: "Storefront sections" })
  const section = (name: string) => sheet.getByRole("link", { name })
  await sectionButton(page).focus()
  await page.keyboard.press("Enter")
  await expect(section("Pages")).toBeFocused()
  await expect(section("Pages")).toHaveAttribute("aria-current", "page")
  await page.keyboard.press("Escape")
  await expect(sheet).toBeHidden()
  await expect(sectionButton(page)).toBeFocused()

  await sectionButton(page).click()
  await expect(sheet.getByRole("link")).toHaveText(SECTIONS)
  // At the bottom of the screen, once it stopped moving.
  await expect
    .poll(async () => {
      const { x, y, width, height } = (await sheet.boundingBox())!
      return { x, width, bottom: y + height }
    })
    .toEqual({ x: 8, width: PHONE.width - 16, bottom: PHONE.height - 8 })
  expect((await section("Media").boundingBox())!.height).toBe(44)
  await section("Media").click()
  await expect(page).toHaveURL(/\/app\/storefront\/media$/)
  await expect(sheet).toBeHidden()
  await expect(sectionButton(page)).toHaveText("Media")

  // It opens at the section that is shown, which is not the first here.
  await sectionButton(page).focus()
  await page.keyboard.press("Enter")
  await expect(section("Media")).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(sheet).toBeHidden()
  await expect(page).toHaveURL(/\/app\/storefront\/media$/)
})

test("the sheet of a phone closes when what is behind it changes", async ({
  page,
}) => {
  const sheet = page.getByRole("dialog", { name: "Storefront sections" })
  await page.setViewportSize(PHONE)
  await openAdmin(page, "/storefront/pages?q=winter")
  await sectionButton(page).click()
  await sheet.getByRole("link", { name: "Pages" }).click()
  await expect(page).toHaveURL(/\/storefront\/pages$/)
  await expect(sheet).toBeHidden()

  // Going back in the same section.
  await sectionButton(page).click()
  await expect(sheet).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL(/\/storefront\/pages\?q=winter$/)
  await expect(sheet).toBeHidden()
  await expect(sectionButton(page)).toBeFocused()

  // A phone that is turned has the selector, and a wide window the menu.
  await sectionButton(page).click()
  await expect(sheet).toBeVisible()
  await page.setViewportSize({ width: PHONE.height, height: PHONE.width })
  await expect(sheet).toBeHidden()
  await expect(selector(page)).toBeFocused()

  await page.setViewportSize(PHONE)
  await sectionButton(page).click()
  await expect(sheet).toBeVisible()
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(sheet).toBeHidden()
  await expect(ourMenu(page).getByRole("link", { name: "Pages" })).toBeFocused()
})

test.describe("with a finger", () => {
  test.use({ viewport: PHONE, hasTouch: true })

  test("all of a row opens its page, and its menu is beside it", async ({
    page,
    post,
  }) => {
    await post("/admin/content/entries", { type: "page", title: "Home" })
    await openAdmin(page, "/storefront/pages")

    await page.getByRole("button", { name: "Actions for Home" }).tap()
    await expect(page.getByRole("menuitem")).toHaveText([
      "Edit",
      /^Open live page/,
      "Duplicate",
      /^Set as homepage/,
      /^Unpublish/,
      "Delete",
    ])
    await expect(page).toHaveURL(/\/pages$/)
    await page.keyboard.press("Escape")
    await expect(page.getByRole("menu")).toBeHidden()

    // Far from the title, at the end of the line below it.
    const box = (await rows(page).boundingBox())!
    await page.touchscreen.tap(box.x + box.width - 80, box.y + box.height - 16)
    await expect(page).toHaveURL(/\/pages\/sfentry_\w+$/)
  })
})
