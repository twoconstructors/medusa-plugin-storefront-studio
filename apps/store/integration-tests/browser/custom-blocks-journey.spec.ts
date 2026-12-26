/** A page of the store's own blocks, from the editor to a visitor and back. */
import type { Page } from "@playwright/test"
import {
  answerOf,
  button,
  editor,
  ENTRIES,
  expectLive,
  field,
  OWN_ADDRESS,
  PATH,
  progress,
  prompt,
  toggle,
} from "./editor"
import { picker, pickerButton, storeImage, tile } from "./images"
import { expect, openAdmin, setLocales, test } from "./test"

const DE = "de-DE"

async function addBlock(page: Page, label: string) {
  await button(page, "Add block").click()
  await page
    .getByRole("dialog", { name: "Add a block" })
    .getByRole("region", { name: "Your blocks" })
    .getByRole("button", { name: label })
    .click()
}

async function choosePhoto(page: Page, name: string) {
  await button(page, "Add image: Photo").click()
  await tile(page, name).click()
  await pickerButton(page, "Use image").click()
  await expect(picker(page)).toBeHidden()
}

test.beforeEach(({ get, post }) => setLocales(get, post, DE))
test.afterEach(({ get, post }) => setLocales(get, post))

test("a page of a store's own blocks is built, translated and published, and loses one that is gone", async ({
  page,
  request,
  sql,
  get,
}) => {
  await storeImage(request, "ada.png", { alt: "Ada at the loom" })
  await storeImage(request, "grace.png", { alt: "Grace" })
  await openAdmin(page, `${PATH}/create`)
  await field(page, "Title").fill("Our team")

  await addBlock(page, "Testimonial")
  await field(page, "Quote").fill("Linen for life.")
  await field(page, "Name").fill("Ada")
  await choosePhoto(page, "ada.png")
  await toggle(page, "Testimonial: Linen for life.").click()

  await addBlock(page, "Team")
  await field(page, "Heading").fill("Who we are")
  await button(page, "Add member").click()
  await field(page, "Name").fill("Grace")
  await field(page, "Role").fill("Weaver")
  await choosePhoto(page, "grace.png")
  await expect(progress(page)).toHaveText("Saved")

  await editor(page).getByRole("combobox", { name: "Language" }).click()
  await page.getByRole("option", { name: /^German/ }).click()
  await field(page, "Role").fill("Weberin")
  await toggle(page, "Team: Who we are").click()
  await toggle(page, "Testimonial: Linen for life.").click()
  await field(page, "Quote").fill("Leinen fürs Leben.")
  await expect(progress(page)).toHaveText("Saved")
  const preview = editor(page).frameLocator("iframe")
  await expect(preview.getByText("Leinen fürs Leben.")).toBeVisible()
  await expect(preview.getByText("Weberin")).toBeVisible()
  await button(page, "Publish").click()
  await expectLive(page, "Our team")

  // What a visitor of the example storefront sees.
  const visitor = await page.context().newPage()
  const address = `${process.env.BROWSER_TEST_STOREFRONT_URL}/our-team`
  await visitor.goto(address)
  await expect(visitor.getByText("Linen for life.")).toBeVisible()
  await expect(
    visitor.getByRole("img", { name: "Ada at the loom" })
  ).toBeVisible()
  await expect(
    visitor.getByRole("heading", { name: "Who we are" })
  ).toBeVisible()
  await expect(visitor.getByText("Weaver")).toBeVisible()

  // What a storefront with more languages gets.
  const [{ token }] = await sql(
    "select token from api_key where type = 'publishable' order by created_at limit 1"
  )
  const { entry: live } = await answerOf(
    request.get("/store/content/entries/page/our-team", {
      headers: { "x-publishable-api-key": token },
      params: { locale: DE },
    })
  )
  const [quote, team] = live.blocks
  expect(quote).toMatchObject({
    type: "testimonial",
    fields: {
      quote: "Leinen fürs Leben.",
      author: "Ada",
      photo: { alt: "Ada at the loom" },
    },
  })
  expect(team.fields.members).toMatchObject([
    { fields: { name: "Grace", role: "Weberin", photo: { alt: "Grace" } } },
  ])

  // As when the store lost the Testimonial's definition.
  await expect(page).toHaveURL(OWN_ADDRESS)
  const id = page.url().split("/").pop()
  await sql(
    `update storefront_studio_entry_version
     set content = jsonb_set(content, '{blocks,0,type}', '"old_quote"')
     where entry_id = $1 and status = 'draft'`,
    [id]
  )
  await page.reload()
  await field(page, "Title").fill("The team")
  await button(page, "Publish").click()
  const problem = editor(page)
    .getByRole("region", { name: /^Fix 1 thing to publish$/ })
    .getByRole("button")
  await expect(problem).toHaveText(
    "Old quote: This store no longer has this kind of block. Remove it."
  )
  await problem.click()
  await expect(button(page, "Old quote actions")).toBeFocused()
  await page.keyboard.press("Enter")
  await page.getByRole("menuitem", { name: "Remove" }).click()
  await prompt(page).getByRole("button", { name: "Remove" }).click()
  await expect(toggle(page, "Team: Who we are")).toBeFocused()
  await button(page, "Publish").click()
  await expectLive(page, "The team")
  const { entry } = await get(`${ENTRIES}/${id}`)
  expect(entry.draft.blocks).toHaveLength(1)

  await visitor.goto(address)
  await expect(
    visitor.getByRole("heading", { name: "Who we are" })
  ).toBeVisible()
  await expect(visitor.getByText("Linen for life.")).toHaveCount(0)
  await visitor.close()
})
