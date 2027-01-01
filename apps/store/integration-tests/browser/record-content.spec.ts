/**
 * The content of a collection and of a category: the section on Medusa's own page,
 * and the editor that it opens.
 */
import type { Page, Route } from "@playwright/test"
import { description } from "./descriptions"
import {
  button,
  close,
  editor,
  ENTRIES,
  expectLive,
  liveMessage,
  progress,
  prompt,
  publishSummary,
  richText,
  summary,
} from "./editor"
import { hero } from "./preview"
import { test, type Kind } from "./records"
import { expect, openAdmin, setLocales } from "./test"

const DE = "de-DE"
const TEXTS = {
  collection: {
    several: "collections",
    editors: "/storefront/collections",
    none: "None yet. Here you can add a text and blocks, which your storefront shows with the products of this collection.",
    first: "",
    summary: "Goes live at once in all sales channels, because Medusa has none for a collection.",
    unknown: "Goes live at once",
    offline: "Visitors will see only the products of this collection",
  },
  category: {
    several: "categories",
    // The categories of the blog have `/storefront/categories`.
    editors: "/storefront/product-categories",
    none: "None yet. Your storefront shows the plain description above. The first draft starts from it.",
    first: "For warm days",
    summary: "Goes live at once in all sales channels, because Medusa has none for a category.",
    unknown: "Visitors see it as soon as they can see the category.",
    offline: "Visitors get Medusa’s plain description instead",
  },
}

const section = (page: Page) =>
  page.getByRole("region", { name: "Storefront content", exact: true })
const addButton = (page: Page) =>
  section(page).getByRole("button", { name: "Add content" })
const editLink = (page: Page) =>
  section(page).getByRole("link", { name: "Edit storefront content" })
const box = (page: Page) => editor(page).locator(".sfs-described-record")
const frame = (page: Page) => editor(page).frameLocator("iframe")
const address = (page: Page) => editor(page).locator(".sfs-preview-address")
const pathOf = (kind: Kind, id: string) => `/${TEXTS[kind].several}/${id}`
const site = () => process.env.BROWSER_TEST_STOREFRONT_URL!

for (const kind of ["collection", "category"] as const) {
  const { several, editors, none, first, summary: visibility, offline, unknown } =
    TEXTS[kind]

  test(`the content of a ${kind} is begun on its page, and published`, async ({
    page,
    context,
    get,
    post,
    makeSummer,
  }) => {
    await setLocales(get, post, DE)
    const id = await makeSummer(kind)
    await openAdmin(page, pathOf(kind, id))
    await expect(section(page)).toHaveText(
      `Storefront contentAdd content${none}`
    )

    await addButton(page).click()
    await expect(page).toHaveURL(
      new RegExp(`/app${editors}/sfentry_\\w+$`)
    )
    await expect(editor(page)).toHaveAccessibleName("Summer")
    await expect(editor(page).getByRole("tab")).toHaveText(["Content", "History"])
    await expect(box(page)).toHaveText(
      `Summer keeps its name and products from Medusa.Open ${kind}`
    )
    await expect(box(page).getByRole("link")).toHaveAttribute(
      "href",
      `/app${pathOf(kind, id)}`
    )
    await expect(description(page)).toHaveText(first)
    await expect(address(page)).toContainText(`/${several}/summer`)
    await expect(
      editor(page).getByRole("heading", { name: "Blocks above the products" })
    ).toContainText("(optional)")

    await description(page).fill("Light linen")
    await expect(frame(page).getByText("Light linen")).toBeVisible()
    await expect(
      frame(page).getByRole("heading", { name: "Summer" })
    ).toBeVisible()
    await expect(frame(page).getByText("Towel")).toBeVisible()
    await expect(progress(page)).toHaveText("Saved")

    await button(page, "Publish").click()
    await expect(summary(page)).toHaveAccessibleName(
      "Publish the content of Summer"
    )
    await expect(summary(page)).toContainText("This content goes live")
    await expect(summary(page)).toContainText(
      "A language that is off shows none of it, only what Medusa has."
    )
    await expect(summary(page)).toContainText(visibility)
    await publishSummary(page)
    await expectLive(page, "The content of Summer")
    const opened = context.waitForEvent("page")
    await liveMessage(page, "Summer")
      .getByRole("link", { name: "Open on storefront" })
      .click()
    const shop = await opened
    await expect(shop).toHaveURL(`${site()}/${several}/summer`)
    await expect(shop.getByText("Light linen")).toBeVisible()
    await shop.close()

    await close(page)
    await expect(page).toHaveURL(new RegExp(`/app${pathOf(kind, id)}$`))
    await expect(editLink(page)).toBeFocused()
    await expect(section(page)).toContainText("Published")
    await expect(section(page)).toContainText("Light linen")
    await expect(section(page)).toContainText("German (Germany): not started")
    await setLocales(get, post)
  })

  test(`the editor of a ${kind} leads back to it, or to Medusa's list when it is gone`, async ({
    page,
    get,
    remove,
    makeSummer,
    write,
  }) => {
    const id = await makeSummer(kind)
    const entry = await write(kind, id, {
      fields: { description: richText("Light linen") },
    })

    // By its address on its own.
    await openAdmin(page, `${editors}/${entry}`)
    await expect(description(page)).toHaveText("Light linen")
    await close(page)
    await expect(page).toHaveURL(new RegExp(`/app${pathOf(kind, id)}$`))
    await expect(editLink(page)).toBeFocused()

    await editLink(page).click()
    await expect(description(page)).toHaveText("Light linen")
    await remove(`/admin/${kind === "category" ? "product-categories" : several}/${id}`)
    await expect
      .poll(async () => (await get(ENTRIES)).count, { timeout: 15_000 })
      .toBe(0)
    await page.evaluate(() => window.dispatchEvent(new Event("focus")))
    await expect(editor(page)).toContainText(
      `This ${kind} no longer exists in Medusa, and its content is deleted with it.`
    )
    await close(page)
    await expect(page).toHaveURL(new RegExp(`/app/${several}$`))

    await page.goto(`/app${editors}/${entry}`)
    await expect(editor(page)).toContainText("This content doesn’t exist")
    await button(page, `Show all ${several}`).click()
    await expect(page).toHaveURL(new RegExp(`/app/${several}$`))
  })

  test(`the content of a ${kind} is taken offline and deleted on its page`, async ({
    page,
    get,
    post,
    makeSummer,
    write,
  }) => {
    const id = await makeSummer(kind)
    const entry = await write(kind, id, { blocks: [hero("New in")] })
    await openAdmin(page, pathOf(kind, id))
    const menu = page.getByRole("button", {
      name: "Actions for the content of Summer",
    })
    const item = (name: string) => page.getByRole("menuitem", { name })
    await menu.click()
    await expect(item("Unpublish")).toBeDisabled()
    await expect(item("Unpublish")).toContainText("This content isn’t published.")
    await page.keyboard.press("Escape")

    await post(`${ENTRIES}/${entry}/publish`, { revision: 2 })
    await page.evaluate(() => window.dispatchEvent(new Event("focus")))
    await expect(section(page)).toContainText("Published")
    await menu.click()
    await item("Unpublish").click()
    await expect(prompt(page)).toContainText("Unpublish the content of Summer?")
    await expect(prompt(page)).toContainText(offline)
    await prompt(page).getByRole("button", { name: "Unpublish" }).click()
    await expect(
      page.getByText("The content of Summer was unpublished")
    ).toBeVisible()
    await expect(section(page)).toContainText("Draft")
    await expect(menu).toBeFocused()

    await menu.click()
    await item("Delete").click()
    await expect(prompt(page)).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(prompt(page)).toBeHidden()
    await expect(menu).toBeFocused()

    await menu.click()
    await item("Delete").click()
    await expect(prompt(page)).toContainText(`The ${kind} stays.`)
    const failing = (route: Route) => route.fulfill({ status: 500, json: {} })
    await page.route(`**${ENTRIES}/${entry}`, failing)
    await prompt(page).getByRole("textbox").fill("Summer")
    await prompt(page).getByRole("button", { name: "Delete" }).click()
    await expect(prompt(page).getByRole("alert")).toBeVisible()
    await page.unroute(`**${ENTRIES}/${entry}`, failing)
    await prompt(page).getByRole("textbox").fill("Summer")
    await prompt(page).getByRole("button", { name: "Delete" }).click()
    await expect(
      page.getByText("The content of Summer was deleted")
    ).toBeVisible()
    await expect(addButton(page)).toBeFocused()
    expect((await get(ENTRIES)).count).toBe(0)
  })

  test(`without its ${kind}, the content is edited and published`, async ({
    page,
    makeSummer,
    write,
  }) => {
    const id = await makeSummer(kind)
    const entry = await write(kind, id, { blocks: [hero("New in")] })
    const route = `**/admin/content/${several}/*`
    // Medusa's roles are a licensed feature, so this is what it would answer.
    await page.route(route, (route) =>
      route.fulfill({ status: 403, json: { type: "forbidden", message: "No" } })
    )
    await openAdmin(page, `${editors}/${entry}`)
    await expect(box(page)).toContainText(`Your role in Medusa may not see ${several}`)
    await expect(
      frame(page).getByRole("heading", { name: "New in" })
    ).toBeVisible()
    await expect(address(page)).toHaveText("")

    await page.unroute(route)
    await page.route(route, (route) => route.fulfill({ status: 500, json: {} }))
    await page.reload()
    await expect(box(page)).toContainText(
      `The ${kind} could not be loaded from Medusa.`
    )
    await button(page, "Publish").click()
    await expect(summary(page)).toHaveAccessibleName("Publish this content")
    await expect(summary(page)).toContainText(unknown)
    await summary(page).getByRole("button", { name: "Cancel" }).click()

    await page.unroute(route)
    await box(page).getByRole("button", { name: "Try again" }).click()
    await expect(editor(page)).toHaveAccessibleName("Summer")
    await expect(address(page)).toContainText(`/${several}/summer`)
  })
}

test("the content of a hidden category says so, and can be published", async ({
  page,
  post,
  remove,
  makeSummer,
  write,
}) => {
  const id = await makeSummer("category", { is_active: false })
  const entry = await write("category", id, { blocks: [hero("New in")] })
  await openAdmin(page, `${TEXTS.category.editors}/${entry}`)
  await expect(box(page)).toContainText("It isn’t active in Medusa")
  await expect(
    frame(page).getByRole("heading", { name: "New in" })
  ).toBeVisible()

  await button(page, "Publish").click()
  const later =
    "Visitors can’t see this category in Medusa now. They see the content once they can."
  await expect(summary(page)).toContainText(later)
  await publishSummary(page)
  await expect(
    page.locator("[data-sonner-toast]", {
      hasText: "The content of Summer is published",
    })
  ).toContainText(later)

  await post(`/admin/product-categories/${id}`, { is_active: true })
  await page.evaluate(() => window.dispatchEvent(new Event("focus")))
  await expect(box(page)).not.toContainText("active")
  await expect(frame(page).getByRole("heading", { name: "Summer" })).toBeVisible()

  const { product_category: above } = await post("/admin/product-categories", {
    name: "Hidden above",
  })
  await post(`/admin/product-categories/${id}`, {
    parent_category_id: above.id,
  })
  await page.evaluate(() => window.dispatchEvent(new Event("focus")))
  await expect(box(page)).toContainText("A category above it isn’t active")
  await post(`/admin/product-categories/${id}`, { parent_category_id: null })
  await remove(`/admin/product-categories/${above.id}`)
})

test("a section that may not be read says so", async ({ page, makeSummer }) => {
  // Medusa's roles are a licensed feature, so this is what it would answer.
  await page.route("**/admin/content/collections/*", (route) =>
    route.fulfill({ status: 403, json: { type: "forbidden", message: "No" } })
  )
  await openAdmin(page, pathOf("collection", await makeSummer("collection")))
  await expect(section(page)).toHaveText(
    "Storefront contentYour role in Medusa may not see collections."
  )
})

test("taking the content of a hidden category offline promises visitors nothing", async ({
  page,
  post,
  makeSummer,
  write,
}) => {
  const id = await makeSummer("category", { is_active: false })
  const entry = await write("category", id, { blocks: [hero("New in")] })
  await post(`${ENTRIES}/${entry}/publish`, { revision: 2 })
  await openAdmin(page, `/categories/${id}`)
  for (const action of ["Unpublish", "Delete"]) {
    await page
      .getByRole("button", { name: "Actions for the content of Summer" })
      .click()
    await page.getByRole("menuitem", { name: action }).click()
    await expect(prompt(page)).toContainText(`${action} the content of Summer?`)
    await expect(prompt(page)).not.toContainText("isitors")
    await page.keyboard.press("Escape")
    await expect(prompt(page)).toBeHidden()
  }
})
