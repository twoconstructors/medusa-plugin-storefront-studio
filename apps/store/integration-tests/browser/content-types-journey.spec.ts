/** A shop of the store's own content type, from the editor to a visitor in two languages. */
import {
  button,
  editor,
  expectLive,
  field,
  progress,
  publishPage,
} from "./editor"
import { picker, pickerButton, storeImage, tile } from "./images"
import { makeShop, SHOP, SHOP_ADDRESS, SHOPS } from "./shops"
import { expect, openAdmin, setLocales, test } from "./test"

const DE = "de-DE"

test.beforeEach(({ get, post }) => setLocales(get, post, DE))
test.afterEach(({ get, post }) => setLocales(get, post))

test("a shop is written, previewed, translated and published, and a menu leads to it", async ({
  page,
  request,
  context,
  post,
}) => {
  await storeImage(request, "door.png", { alt: "The blue door" })
  await openAdmin(page, `${SHOPS}/create`)
  await field(page, "Title").fill("Riga")
  await field(page, "Street address").fill("Brīvības iela 1\nRīga")
  await field(page, "Phone").fill("+371 20 000 000")
  await button(page, "Add image: Photo").click()
  await tile(page, "door.png").click()
  await pickerButton(page, "Use image").click()
  await expect(picker(page)).toBeHidden()
  await editor(page).getByLabel(/^Open since/).fill("2020-03-15")
  await button(page, "Add opening time").click()
  await field(page, "Days").fill("Mon to Fri")
  await field(page, "Hours").fill("10 to 18")
  await expect(progress(page)).toHaveText("Saved")

  const preview = editor(page).frameLocator("iframe")
  await expect(preview.getByRole("heading", { name: "Riga" })).toBeVisible()
  await expect(preview.getByText("10 to 18")).toBeVisible()
  await expect(preview.getByText("March 15, 2020")).toBeVisible()

  await editor(page).getByRole("combobox", { name: "Language" }).click()
  await page.getByRole("option", { name: /^German/ }).click()
  await field(page, "Days").fill("Mo bis Fr")
  await field(page, "Title").fill("Laden Riga")
  await expect(preview.getByText("Mo bis Fr")).toBeVisible()
  await publishPage(page)
  await expectLive(page, "Riga")
  await expect(page).toHaveURL(SHOP_ADDRESS)
  const id = page.url().split("/").pop()

  const { entry: menu } = await post("/admin/content/entries", {
    type: "menu",
    title: "Main menu",
    role: "header",
  })
  const { entry: filled } = await post(`/admin/content/entries/${menu.id}`, {
    revision: 1,
    title: "Main menu",
    fields: {
      items: [{ fields: { label: "", link: `${SHOP}:${id}`, depth: 0 } }],
    },
  })
  await post(`/admin/content/entries/${menu.id}/publish`, {
    revision: filled.draft.revision,
  })
  await makeShop(post, "Cesis")
  await makeShop(post, "Liepaja", { isLive: true })

  const visitor = await context.newPage()
  const site = process.env.BROWSER_TEST_STOREFRONT_URL
  await visitor.goto(`${site}/locations`)
  const shops = visitor.locator(".shops a")
  // The one that is not published is not there.
  await expect(shops).toHaveText(["Liepaja", "Riga"])
  await shops.last().click()
  await expect(visitor).toHaveURL(`${site}/locations/riga`)
  await expect(visitor).toHaveTitle(/^Riga/)
  await expect(visitor.getByText("Brīvības iela 1")).toBeVisible()
  await expect(visitor.getByRole("link", { name: /371/ })).toHaveAttribute(
    "href",
    "tel:+37120000000"
  )
  await expect(visitor.getByRole("img", { name: "The blue door" })).toBeVisible()
  await expect(visitor.getByText("March 15, 2020")).toBeVisible()
  await expect(
    visitor.getByRole("navigation").getByRole("link", { name: "Riga" })
  ).toHaveAttribute("href", "/locations/riga")

  await visitor.goto(`${site}/de/locations`)
  await shops.filter({ hasText: "Laden Riga" }).click()
  await expect(visitor).toHaveURL(`${site}/de/locations/riga`)
  await expect(visitor.getByText("Mo bis Fr")).toBeVisible()
  // What is not translated is in the original.
  await expect(visitor.getByText("Brīvības iela 1")).toBeVisible()
  await expect(visitor.getByText("15. März 2020")).toBeVisible()
  await expect(
    visitor.getByRole("navigation").getByRole("link", { name: "Laden Riga" })
  ).toHaveAttribute("href", "/de/locations/riga")

  for (const address of ["locations/cesis", "locations/none", "xx/locations"]) {
    const answer = await visitor.goto(`${site}/${address}`)
    expect(answer?.status()).toBe(404)
  }
  await visitor.close()
})
