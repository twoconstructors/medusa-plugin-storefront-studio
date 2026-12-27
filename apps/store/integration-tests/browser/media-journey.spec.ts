/** The way of an image from a file to the storefront, and of another out again. */
import type { Page } from "@playwright/test"
import {
  answerOf,
  button,
  close,
  editor,
  expectLive,
  field,
  PATH,
  progress,
  publishPage,
} from "./editor"
import {
  fileOf,
  imageCard,
  picker,
  pickerButton,
  previewImage,
  tile,
} from "./images"
import { expect, openAdmin, setLocales, test } from "./test"

const LV = "lv-LV"
const MEDIA = "/app/storefront/media"

const uploads = (page: Page) =>
  page.getByRole("dialog", { name: "Upload images" })
const opened = (page: Page, name: string) =>
  page.getByRole("dialog", { name, exact: true })
const link = (page: Page, name: string) =>
  page.getByRole("list", { name: "Images" }).getByRole("link", { name })
const save = (page: Page, name: string) =>
  opened(page, name).getByRole("button", { name: "Save" }).click()

test.beforeEach(({ get, post }) => setLocales(get, post, LV))
test.afterEach(({ get, post }) => setLocales(get, post))

test("an image is uploaded, described, translated, used and published, and an unused one is deleted", async ({
  page,
  request,
  sql,
}) => {
  const storefront = process.env.BROWSER_TEST_STOREFRONT_URL!
  await openAdmin(page, "/storefront/media")
  // While the list loads, the button is another one.
  await expect(page.getByText("No images yet")).toBeVisible()
  const chooser = page.waitForEvent("filechooser")
  await page.getByRole("button", { name: "Upload", exact: true }).click()
  await (
    await chooser
  ).setFiles([fileOf("shirt.png"), fileOf("towel.png")])
  await expect(uploads(page)).toContainText("2 of 2 images added")
  await page.keyboard.press("Escape")

  // What it shows, in both languages.
  await link(page, "shirt.png").click()
  await opened(page, "shirt.png").getByLabel("Alt text").fill("Linen shirt")
  await save(page, "shirt.png")
  await expect(opened(page, "shirt.png")).toBeHidden()
  await link(page, "shirt.png").click()
  await opened(page, "shirt.png")
    .getByRole("combobox", { name: "Language" })
    .click()
  await page.getByRole("option", { name: "Latvian" }).click()
  await expect(opened(page, "shirt.png")).toContainText("English: Linen shirt")
  await opened(page, "shirt.png").getByLabel("Alt text").fill("Lina krekls")
  await save(page, "shirt.png")
  await expect(opened(page, "shirt.png")).toBeHidden()

  // On a page.
  await page.goto(`/app${PATH}/create`)
  await field(page, "Title").fill("About us")
  await button(page, "Add block").click()
  await page
    .getByRole("dialog", { name: "Add a block" })
    .getByRole("button", { name: "Hero" })
    .click()
  await field(page, "Heading").fill("Linen made in Riga")
  await button(page, "Add image: Image").click()
  await tile(page, "shirt.png").click()
  await pickerButton(page, "Use image").click()
  await expect(picker(page)).toBeHidden()
  await expect(imageCard(page, "Image")).toContainText("Alt text: Linen shirt")
  await expect(progress(page)).toHaveText("Saved")
  await publishPage(page)
  await expectLive(page, "About us")

  // In the storefront. Of its pages, only the preview has a language.
  await expect(previewImage(page)).toHaveAttribute("alt", "Linen shirt")
  await editor(page).getByRole("combobox", { name: "Language" }).click()
  await page.getByRole("option", { name: /^Latvian/ }).click()
  await expect(previewImage(page)).toHaveAttribute("alt", "Lina krekls")
  await close(page)
  await expect(editor(page)).toHaveCount(0)
  const visitor = await page.context().newPage()
  await visitor.goto(`${storefront}/about-us`)
  const image = visitor.locator(".hero img")
  await expect(image).toHaveAttribute("alt", "Linen shirt")
  const file = new URL((await image.getAttribute("src"))!).pathname
  expect((await request.get(file)).headers()["content-type"]).toBe("image/png")
  await visitor.close()
  // What a storefront with more languages gets.
  const [{ token }] = await sql(
    "select token from api_key where type = 'publishable' order by created_at limit 1"
  )
  const { entry } = await answerOf(
    request.get("/store/content/entries/page/about-us", {
      headers: { "x-publishable-api-key": token },
      params: { locale: LV },
    })
  )
  expect(entry.blocks[0].fields.image.alt).toBe("Lina krekls")

  // The one in use stays, and the other one goes.
  await page.goto(MEDIA)
  await expect(link(page, "shirt.png")).toContainText("Used in 1")
  await link(page, "shirt.png").click()
  const inUse = opened(page, "shirt.png").getByRole("button", { name: "Delete" })
  await expect(inUse).toBeDisabled()
  await expect(inUse).toHaveAccessibleDescription(
    "In use, so it can’t be deleted"
  )
  await page.keyboard.press("Escape")
  await expect(link(page, "towel.png")).toContainText("Not used")
  await link(page, "towel.png").click()
  await opened(page, "towel.png").getByRole("button", { name: "Delete" }).click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Delete" })
    .click()
  await expect(link(page, "towel.png")).toHaveCount(0)
  await expect(link(page, "shirt.png")).toBeVisible()
})
