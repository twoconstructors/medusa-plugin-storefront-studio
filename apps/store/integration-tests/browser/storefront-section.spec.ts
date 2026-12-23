import type { Page } from "@playwright/test"
import { expect, openAdmin, PHONE, test } from "./test"

const LIST = "**/admin/content/entries?*"

const medusaMenu = (page: Page) =>
  page.getByRole("complementary").getByRole("link", { name: "Storefront" })
const ourMenu = (page: Page) =>
  page.getByRole("navigation", { name: "Storefront" })
/** The texts in the table, row by row. */
const rows = (page: Page) => page.locator("tbody").getByRole("row")
const columns = (page: Page) => page.getByRole("columnheader")

test("the menu item leads to the pages", async ({ page }) => {
  await openAdmin(page, "/login")
  await expect(page).toHaveURL(/\/app\/orders$/)

  await medusaMenu(page).click()

  await expect(page).toHaveURL(/\/app\/storefront\/pages$/)
  await expect(page).toHaveTitle("Pages - Medusa")
  await expect(page.getByRole("heading", { name: "Pages" })).toBeVisible()
  await expect(medusaMenu(page)).toHaveAttribute("aria-current", "page")
  await expect(ourMenu(page).getByRole("link")).toHaveText(["Pages"])
  await expect(ourMenu(page).getByRole("link")).toHaveAttribute(
    "aria-current",
    "page"
  )
  await expect(page.getByRole("combobox", { name: "Section" })).toBeHidden()

  // The redirect is not a step of its own for the back button.
  await page.goBack()
  await expect(page).toHaveURL(/\/app\/orders$/)
})

test("a store without pages says so", async ({ page }) => {
  await openAdmin(page, "/storefront/pages")

  await expect(page.getByText("No pages yet")).toBeVisible()
  await expect(page.getByRole("table")).toBeHidden()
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
  const today = new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format()

  await openAdmin(page, "/storefront/pages")

  // The last edited first. With one sales channel, there is no column for them.
  await expect(columns(page)).toHaveText([
    "Title",
    "Address",
    "Status",
    "Edited",
  ])
  for (const [index, cells] of [
    ["About us", "/about-us", "Unpublished changes", today],
    ["Contact", "/contact", "Published", today],
    ["Untitled", "-", "Draft", today],
  ].entries()) {
    await expect(rows(page).nth(index).getByRole("cell")).toHaveText(cells)
  }
  await expect(rows(page)).toHaveCount(3)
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

  await expect(columns(page).nth(3)).toHaveText("Sales channels")
  for (const [index, text] of [
    "All sales channels",
    "Shop & Co, Web",
    "Shop & Co, Web + 1 more",
    "None",
  ].entries()) {
    await expect(rows(page).nth(index).getByRole("cell").nth(3)).toHaveText(
      text
    )
  }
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

  await expect(page.getByRole("alert")).toContainText(
    "The pages could not be loaded"
  )
  await page.unroute(LIST)
  await page.getByRole("button", { name: "Try again" }).click()
  await expect(rows(page)).toContainText(["About us"])
  await expect(page.getByRole("alert")).toBeHidden()
})

test("on a phone, the menu is a selector and a row is short", async ({
  page,
  post,
}) => {
  await post("/admin/sales-channels", { name: "Web" })
  await post("/admin/content/entries", {
    type: "page",
    title: "A title that is much too long for the width of any phone",
    slug: "about-us",
  })
  await page.setViewportSize(PHONE)

  await openAdmin(page, "/storefront/pages")

  const selector = page.getByRole("combobox", { name: "Section" })
  await expect(selector).toHaveText("Pages")
  await expect(ourMenu(page)).toBeHidden()
  await expect(columns(page)).toHaveText(["Title", "Status"])
  await expect(rows(page).getByRole("cell")).toHaveText([/^A title/, "Draft"])
  // Nothing is wider than the screen.
  const table = await page.getByRole("table").boundingBox()
  expect(table!.x + table!.width).toBeLessThanOrEqual(PHONE.width)

  await selector.click()
  await page.getByRole("option", { name: "Pages" }).click()
  await expect(page).toHaveURL(/\/app\/storefront\/pages$/)
})
