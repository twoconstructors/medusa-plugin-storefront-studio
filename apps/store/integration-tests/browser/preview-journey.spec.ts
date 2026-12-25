/** The way of a page from nothing to the storefront, as an editor goes it. */
import {
  button,
  close,
  editor,
  expectLive,
  field,
  liveMessage,
  PATH,
  progress,
} from "./editor"
import { expect, openAdmin, test, titles } from "./test"

test("a page is created, seen in the preview, published and opened live", async ({
  page,
  context,
}) => {
  const storefront = process.env.BROWSER_TEST_STOREFRONT_URL!
  await openAdmin(page, PATH)
  await page.getByRole("link", { name: "Create", exact: true }).click()

  await field(page, "Title").pressSequentially("About us")
  await button(page, "Add block").click()
  await page
    .getByRole("dialog", { name: "Add a block" })
    .getByRole("button", { name: "Hero" })
    .click()
  await expect(field(page, "Heading")).toBeFocused()
  await page.keyboard.type("Linen made")
  const heading = editor(page).frameLocator("iframe").getByRole("heading")
  await expect(heading).toHaveText("Linen made")
  await page.keyboard.type(" in Riga")
  await expect(heading).toHaveText("Linen made in Riga")
  await expect(progress(page)).toHaveText("Saved")

  // Until it is published, only the preview shows it.
  const address = `${storefront}/about-us`
  expect((await page.request.get(address)).status()).toBe(404)
  await button(page, "Publish").click()
  await expectLive(page, "About us")

  const [opened] = await Promise.all([
    context.waitForEvent("page"),
    liveMessage(page, "About us").getByRole("link", { name: "Open page" }).click(),
  ])
  await expect(opened).toHaveURL(address)
  await expect(opened.getByRole("heading")).toHaveText("Linen made in Riga")
  expect(await opened.evaluate(() => window.opener)).toBeNull()
  await opened.close()
  // The editor is still there, as it was left.
  await expect(field(page, "Heading")).toHaveValue("Linen made in Riga")

  // A change is not live yet, and the list leads to what is.
  await field(page, "Heading").fill("Not yet")
  await expect(heading).toHaveText("Not yet")
  await close(page)
  await expect(titles(page)).toHaveText(["About us"])
  await page.getByRole("button", { name: "Actions for About us" }).click()
  const [live] = await Promise.all([
    context.waitForEvent("page"),
    page.getByRole("menuitem", { name: "Open live page" }).click(),
  ])
  await expect(live).toHaveURL(address)
  await expect(live.getByRole("heading")).toHaveText("Linen made in Riga")
})
