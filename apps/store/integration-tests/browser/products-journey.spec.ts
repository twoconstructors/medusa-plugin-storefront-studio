/** One product's description, from Medusa's page of the product to its end. */
import type { Page } from "@playwright/test"
import {
  description,
  editLink,
  section,
  test,
  writeButton,
} from "./descriptions"
import {
  button,
  close,
  editor,
  ENTRIES,
  expectLive,
  progress,
  publishPage,
} from "./editor"
import { expect, openAdmin, setLocales } from "./test"

const DE = "de-DE"

test.beforeEach(({ get, post }) => setLocales(get, post, DE))
test.afterEach(({ get, post }) => setLocales(get, post))

test("a product is described, translated and published, and then deleted", async ({
  page,
  context,
  get,
  makeShirt,
}) => {
  const productId = await makeShirt()
  const shop = await context.newPage()
  const address = `${process.env.BROWSER_TEST_STOREFRONT_URL}/products/linen-shirt`
  const visit = (query = "") => shop.goto(address + query)
  const text = (value: string) => shop.getByText(value, { exact: true })
  await visit()
  await expect(text("Plain linen")).toBeVisible()

  // Begun on the product's page in Medusa, with Medusa's own text.
  await openAdmin(page, `/products/${productId}`)
  await writeButton(page).click()
  await expect(description(page)).toHaveText("Plain linen")
  await description(page).fill("Woven in Riga")
  await button(page, "Add block").click()
  const drawer = page.getByRole("dialog", { name: "Add a block" })
  await drawer.getByRole("button", { name: /^Hero/ }).click()
  await expect(drawer).toBeHidden()
  const heading = editor(page).getByRole("textbox", {
    name: "Heading",
    exact: true,
  })
  await heading.fill("Made to last")

  // Translated, from one missing text to the next.
  await editor(page).getByRole("combobox", { name: "Language" }).click()
  await page.getByRole("option", { name: /^German/ }).click()
  await button(page, "Next missing").click()
  await expect(description(page)).toBeFocused()
  await page.keyboard.type("Gewebt in Riga")
  await button(page, "Next missing").click()
  await expect(heading).toBeFocused()
  await page.keyboard.type("Lange haltbar")
  await expect(button(page, "Next missing")).toBeDisabled()
  await expect(progress(page)).toHaveText("Saved")

  // Visitors see it only after the publish.
  await visit()
  await expect(text("Plain linen")).toBeVisible()
  await publishPage(page)
  await expectLive(page, "The description of Linen shirt")
  for (const [query, ...texts] of [
    ["", "Woven in Riga", "Made to last"],
    [`?locale=${DE}`, "Gewebt in Riga", "Lange haltbar"],
  ]) {
    await visit(query)
    for (const value of texts) {
      await expect(text(value)).toBeVisible()
    }
    await expect(text("Plain linen")).toHaveCount(0)
  }

  // Back on the product's page, which says how it is now.
  await close(page)
  await expect(page).toHaveURL(new RegExp(`/app/products/${productId}$`))
  await expect(editLink(page)).toBeFocused()
  for (const value of ["Published", "Woven in Riga", "Hero", "All ready"]) {
    await expect(section(page).getByText(value, { exact: true })).toBeVisible()
  }
  await editLink(page).click()
  await description(page).fill("Woven by hand")
  await close(page)
  await expect(section(page)).toContainText("Unpublished changes")
  await expect(section(page)).toContainText("Woven by hand")
  await visit()
  await expect(text("Woven in Riga")).toBeVisible()

  // Deleted with its product, on the same page.
  await menuOf(page, "Linen shirt").click()
  await page.getByRole("menuitem", { name: "Delete" }).click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Delete" })
    .click()
  await expect(page).toHaveURL(/\/app\/products$/)
  await expect
    .poll(async () => (await get(ENTRIES)).count, { timeout: 15_000 })
    .toBe(0)
  expect((await visit())?.status()).toBe(404)
  await page.goto("/app/storefront/products?q=linen")
  await expect(page.getByText("No results")).toBeVisible()
  await shop.close()
})

/** Medusa's menu beside a product's name. It has no name of its own. */
const menuOf = (page: Page, title: string) =>
  page
    .getByRole("heading", { name: title, exact: true })
    .locator("..")
    .locator("button[aria-haspopup=menu]")
