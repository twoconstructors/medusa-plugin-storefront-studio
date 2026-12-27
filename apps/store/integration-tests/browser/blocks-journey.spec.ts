/** A page with the blocks beside Hero and Rich text, from the editor to a visitor. */
import type { Page } from "@playwright/test"
import {
  answerOf,
  button,
  editor,
  expectLive,
  field,
  PATH,
  progress,
  publishPage,
  toggle,
} from "./editor"
import { picker, pickerButton, storeImage, tile } from "./images"
import {
  chooseProducts,
  chosenProduct,
  chosenProducts,
  pickerAction,
  productPicker,
  productSearch,
  productTick,
} from "./products"
import { expect, openAdmin, setLocales, test } from "./test"

const DE = "de-DE"

async function addBlock(page: Page, label: string) {
  await button(page, "Add block").click()
  await page
    .getByRole("dialog", { name: "Add a block" })
    .getByRole("button", { name: label })
    .click()
}

test.beforeEach(({ get, post }) => setLocales(get, post, DE))
test.afterEach(({ get, post }) => setLocales(get, post))

test("a page is built from all four blocks, translated and published", async ({
  page,
  request,
  sql,
}) => {
  await storeImage(request, "loom.png", { alt: "A loom" })
  await openAdmin(page, `${PATH}/create`)
  await field(page, "Title").fill("Our shop")

  await addBlock(page, "Image with text")
  await button(page, "Add image: Image").click()
  await tile(page, "loom.png").click()
  await pickerButton(page, "Use image").click()
  await expect(picker(page)).toBeHidden()
  await field(page, "Heading").fill("Our workshop")
  await field(page, "Text").fill("Two mills and a loom")
  await toggle(page, "Image with text: Our workshop").click()

  await addBlock(page, "Product grid")
  await field(page, "Heading").fill("New this week")
  await chooseProducts(page).click()
  await productTick(page, "Medusa T-Shirt").click()
  await productSearch(page).fill("Sweat")
  await expect(productTick(page, "Medusa T-Shirt")).toHaveCount(0)
  await productTick(page, "Medusa Sweatshirt").click()
  await productSearch(page).fill("Shorts")
  await productTick(page, "Medusa Shorts").click()
  await pickerAction(page, "Save").click()
  await expect(productPicker(page)).toBeHidden()
  await chosenProduct(page, "Medusa T-Shirt").click()
  await page.getByRole("menuitem", { name: "Move later" }).click()
  await expect(chosenProducts(page)).toHaveText([
    "Medusa Sweatshirt",
    "Medusa T-Shirt",
    "Medusa Shorts",
  ])
  await field(page, "Limit").fill("2")
  await toggle(page, "Product grid: New this week").click()
  await expect(
    editor(page).getByText("New this week, 3 products")
  ).toBeVisible()

  await addBlock(page, "FAQ")
  await field(page, "Heading").fill("Good to know")
  await button(page, "Add question").click()
  await field(page, "Question").fill("Do you ship abroad?")
  await field(page, "Answer").fill("Yes, everywhere.")
  await toggle(page, "FAQ: Good to know").click()

  await addBlock(page, "Call to action")
  await field(page, "Heading").fill("Visit us")
  await field(page, "Button label").fill("Contact")
  await field(page, "Button link").fill("/contact")
  await toggle(page, "Call to action: Visit us").click()
  await expect(progress(page)).toHaveText("Saved")

  await editor(page).getByRole("combobox", { name: "Language" }).click()
  await page.getByRole("option", { name: /^German/ }).click()
  // The question is still open, as it was in the original.
  await toggle(page, "FAQ: Good to know").click()
  await field(page, "Question").fill("Liefert ihr ins Ausland?")
  await expect(progress(page)).toHaveText("Saved")
  const preview = editor(page).frameLocator("iframe")
  await expect(preview.getByText("Liefert ihr ins Ausland?")).toBeVisible()
  await expect(preview.getByText("Medusa Sweatshirt")).toBeVisible()
  await publishPage(page)
  await expectLive(page, "Our shop")

  // What a visitor of the example storefront sees, with Medusa's own products.
  const visitor = await page.context().newPage()
  await visitor.goto(`${process.env.BROWSER_TEST_STOREFRONT_URL}/our-shop`)
  await expect(visitor.getByRole("heading", { level: 2 })).toHaveText([
    "Our workshop",
    "New this week",
    "Good to know",
    "Visit us",
  ])
  await expect(visitor.getByRole("img", { name: "A loom" })).toBeVisible()
  await expect(visitor.getByText("Two mills and a loom")).toBeVisible()
  await expect(visitor.getByRole("list").getByRole("listitem")).toHaveText([
    "Medusa Sweatshirt€10.00",
    "Medusa T-Shirt€10.00",
  ])
  await expect(visitor.getByText("Yes, everywhere.")).toBeHidden()
  await visitor.getByText("Do you ship abroad?").click()
  await expect(visitor.getByText("Yes, everywhere.")).toBeVisible()
  await expect(visitor.getByRole("link", { name: "Contact" })).toHaveAttribute(
    "href",
    "/contact"
  )
  await visitor.close()

  // What a storefront with more languages gets.
  const [{ token }] = await sql(
    "select token from api_key where type = 'publishable' order by created_at limit 1"
  )
  const { entry } = await answerOf(
    request.get("/store/content/entries/page/our-shop", {
      headers: { "x-publishable-api-key": token },
      params: { locale: DE },
    })
  )
  const faq = entry.blocks.find(({ type }) => type === "faq")
  expect(faq.fields.questions[0].fields).toEqual({
    question: "Liefert ihr ins Ausland?",
    answer: "Yes, everywhere.",
  })
})
