/** The list of a content type that the store adds, and its place in our menu. */
import type { Page } from "@playwright/test"
import { ENTRIES } from "./editor"
import { makeShop, SHOP, SHOPS } from "./shops"
import { expect, openAdmin, PHONE, setLocales, test, titles } from "./test"

const actions = (page: Page, title: string) =>
  page.getByRole("button", { name: `Actions for ${title}`, exact: true })
const item = (page: Page, name: string) => page.getByRole("menuitem", { name })
const heading = (page: Page) =>
  page.getByRole("heading", { level: 1, name: "Shop locations" })

test("the menu leads to the store's own type, which begins with no entries", async ({
  page,
}) => {
  await openAdmin(page, "/storefront/pages")
  const menu = page.getByRole("navigation", { name: "Storefront" })
  await expect(menu).toContainText("Your content")
  await menu.getByRole("link", { name: "Shop locations" }).click()

  await expect(page).toHaveURL(`/app${SHOPS}`)
  await expect(page).toHaveTitle("Your content - Medusa")
  await expect(heading(page)).toBeVisible()
  await expect(
    menu.getByRole("link", { name: "Shop locations" })
  ).toHaveAttribute("aria-current", "page")
  // Medusa's own way back, above the screen.
  await expect(
    page.getByRole("listitem").filter({ hasText: "Shop locations" })
  ).toBeVisible()
  await expect(page.getByText("No shop locations yet")).toBeVisible()
  await page.getByRole("link", { name: "Create shop location" }).click()
  await expect(page).toHaveURL(`/app${SHOPS}/create`)
})

test("its entries are found, sorted and filtered, without the pages", async ({
  page,
  get,
  post,
}) => {
  await setLocales(get, post, "de-DE")
  try {
    await makeShop(post, "Riga", { isLive: true })
    await makeShop(post, "Tallinn")
    await post(ENTRIES, { type: "page", title: "Riga, our city", slug: "riga" })
    await openAdmin(page, SHOPS)

    await expect(titles(page)).toHaveText(["Tallinn", "Riga"])
    const riga = page.getByRole("row").filter({ has: actions(page, "Riga") })
    await expect(riga).toContainText("/locations/riga")
    await expect(riga).toContainText("Published")
    await expect(riga).toContainText("Not started")

    await page.getByRole("searchbox").fill("rig")
    await expect(titles(page)).toHaveText(["Riga"])
    await page.getByRole("searchbox").fill("")
    await page.goto(`/app${SHOPS}?status=draft`)
    await expect(titles(page)).toHaveText(["Tallinn"])

    // The editor opens over the list, which is as it was after it.
    await titles(page).first().click()
    await expect(page).toHaveURL(/sfentry_\w+\?status=draft$/)
    await page.getByRole("button", { name: "Close editor" }).click()
    await expect(page).toHaveURL(`/app${SHOPS}?status=draft`)
    await expect(titles(page).first()).toBeFocused()
  } finally {
    await setLocales(get, post)
  }
})

test("an entry has the actions of a page, except the homepage", async ({
  page,
  post,
  get,
}) => {
  await makeShop(post, "Riga", { isLive: true })
  await openAdmin(page, SHOPS)

  await actions(page, "Riga").click()
  await expect(page.getByRole("menuitem")).toHaveText([
    "Edit",
    "Open live shop location",
    "Duplicate",
    "Unpublish",
    "Delete",
  ])
  await expect(item(page, "Open live shop location")).toHaveAttribute(
    "href",
    `${process.env.BROWSER_TEST_STOREFRONT_URL}/locations/riga`
  )
  await item(page, "Duplicate").click()
  await expect(titles(page)).toHaveText(["Riga (copy)", "Riga"])

  await actions(page, "Riga (copy)").click()
  await expect(item(page, "Unpublish")).toContainText(
    "This shop location isn’t published."
  )
  await item(page, "Delete").click()
  const dialog = page.getByRole("alertdialog")
  await expect(dialog).toContainText("The shop location is deleted with its")
  await dialog.getByRole("textbox").fill("Riga (copy)")
  await dialog.getByRole("button", { name: "Delete" }).click()
  await expect(titles(page)).toHaveText(["Riga"])

  await actions(page, "Riga").click()
  await item(page, "Unpublish").click()
  await expect(dialog).toContainText("“page not found” at /locations/riga,")
  await dialog.getByRole("button", { name: "Unpublish" }).click()
  await expect(
    page.getByRole("row").filter({ has: actions(page, "Riga") })
  ).toContainText("Draft")
  const { entries } = await get(`${ENTRIES}?type=${SHOP}`)
  expect(entries).toMatchObject([{ status: "draft", live: null }])
})

test("an address with a type that the store does not have says so", async ({
  page,
}) => {
  await openAdmin(page, "/storefront/content/event")
  await expect(page.getByText("There is no such content type")).toBeVisible()
  await expect(page.getByText("no content type “event”")).toBeVisible()
  // Nor is it a way to our own types, which have sections of their own.
  await page.goto("/app/storefront/content/page/create")
  await expect(page.getByText("There is no such content type")).toBeVisible()
  await expect(page.getByRole("dialog")).toHaveCount(0)
})

test("on a phone, the sheet has the store's own type too", async ({ page }) => {
  await page.setViewportSize(PHONE)
  await openAdmin(page, SHOPS)
  await page
    .getByRole("button", { name: "Storefront section: Shop locations" })
    .click()
  const sheet = page.getByRole("dialog")
  await expect(sheet.getByRole("link", { name: "Shop locations" })).toBeFocused()
  await sheet.getByRole("link", { name: "Pages" }).click()
  await expect(page).toHaveURL("/app/storefront/pages")
})
