import {
  button,
  close,
  editor,
  expectLive,
  field,
  PATH,
  progress,
  richText,
  richTextBox,
  tab,
  toggle,
} from "./editor"
import { expect, openAdmin, test, titles } from "./test"

/** All of the page editor in one go, from an empty list to what visitors get. */
test("an admin makes a page for one channel, and changes it later", async ({
  page,
  post,
  request,
}) => {
  /** Adds a sales channel, and gives back what its storefront gets. */
  const openShop = async (name: string) => {
    const { sales_channel } = await post("/admin/sales-channels", { name })
    const { api_key } = await post("/admin/api-keys", {
      title: name,
      type: "publishable",
    })
    await post(`/admin/api-keys/${api_key.id}/sales-channels`, {
      add: [sales_channel.id],
    })
    return async (slug: string) => {
      const answer = await request.get(`/store/content/entries/page/${slug}`, {
        headers: { "x-publishable-api-key": api_key.token },
      })
      return answer.ok() ? (await answer.json()).entry : answer.status()
    }
  }
  const inShop = await openShop("Shop")
  const inWholesale = await openShop("Wholesale")
  const publish = button(page, "Publish")
  const problems = editor(page).getByRole("region", { name: /^Fix \d+ things? to publish$/ })
  const addBlock = async (label: string) => {
    await button(page, "Add block").click()
    const drawer = page.getByRole("dialog", { name: "Add a block" })
    await drawer.getByRole("button", { name: label }).click()
    await expect(drawer).toBeHidden()
  }

  await openAdmin(page, PATH)
  await expect(page.getByText("No pages yet")).toBeVisible()
  await page.getByRole("link", { name: "Create page" }).click()
  await expect(field(page, "Title")).toBeFocused()
  await page.keyboard.type("Summer sale")

  await addBlock("Hero")
  await expect(field(page, "Heading")).toBeFocused()
  await field(page, "Button label").fill("To the shop")
  await addBlock("Rich text")
  await expect(richTextBox(page)).toBeFocused()
  await page.keyboard.type("Everything must go")
  await toggle(page, "Rich text: Everything must go").focus()
  await page.keyboard.press("Alt+ArrowUp")
  await expect(editor(page).getByRole("heading", { level: 3 })).toHaveText([
    /^Rich text/,
    /^Hero/,
  ])

  await tab(page, "Settings").click()
  await editor(page)
    .getByRole("radio", { name: "Only some" })
    .click()
  await editor(page)
    .getByRole("checkbox", { name: "Shop", exact: true })
    .click()
  await expect(progress(page)).toHaveText("Saved")

  // It is told what is missing, and visitors get nothing of it.
  await publish.click()
  await expect(problems.getByRole("listitem")).toHaveText([
    "Hero: add a heading",
    "Hero: add a button link, or leave both empty",
  ])
  expect(await inShop("summer-sale")).toBe(404)
  await problems.getByRole("button", { name: /add a heading$/ }).click()
  await expect(field(page, "Heading")).toBeFocused()
  await page.keyboard.type("Summer")
  await problems.getByRole("button", { name: /add a button link/ }).click()
  await expect(field(page, "Button link")).toBeFocused()
  await page.keyboard.type("/sale")
  await expect(problems).toBeHidden()

  await publish.click()
  await expectLive(page, "Summer sale")
  const live = await inShop("summer-sale")
  expect(live).toMatchObject({
    title: "Summer sale",
    blocks: [
      {
        type: "rich_text",
        fields: { content: JSON.parse(richText("Everything must go")) },
      },
      {
        type: "hero",
        fields: {
          heading: "Summer",
          button_label: "To the shop",
          button_link: { url: "/sale" },
        },
      },
    ],
  })
  expect(await inWholesale("summer-sale")).toBe(404)

  // A later change is for admins only, until it is published too.
  await field(page, "Heading").fill("Last days")
  await expect(progress(page)).toHaveText("Saved")
  await close(page)
  await expect(editor(page)).toBeHidden()
  await expect(titles(page)).toHaveText(["Summer sale"])
  await expect(page.locator("tbody")).toContainText("Unpublished changes")
  expect(await inShop("summer-sale")).toEqual(live)

  await titles(page).first().click()
  await toggle(page, "Hero: Last days").click()
  await expect(field(page, "Heading")).toHaveValue("Last days")
  await publish.click()
  await expectLive(page, "Summer sale")
  expect((await inShop("summer-sale")).blocks[1].fields.heading).toBe(
    "Last days"
  )
})
