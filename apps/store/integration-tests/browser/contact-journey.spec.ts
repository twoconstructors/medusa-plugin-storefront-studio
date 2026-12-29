/** A message, from the form on a page to the admin who answers and deletes it. */
import {
  button,
  close,
  editor,
  expectLive,
  field,
  PATH,
  progress,
  publishPage,
} from "./editor"
import { expect, openAdmin, test } from "./test"

test("a form is published, a visitor writes, and the admin reads and deletes it", async ({
  page,
  context,
  sql,
}) => {
  const text = "Do you still make the striped cushion?\n\nIn blue?"
  await openAdmin(page, `${PATH}/create`)
  await field(page, "Title").fill("Contact us")
  await button(page, "Add block").click()
  await page
    .getByRole("dialog", { name: "Add a block" })
    .getByRole("button", { name: "Contact form" })
    .click()
  await field(page, "Heading").fill("Write to us")
  await field(page, "Message after sending").fill("Thank you, we will write.")
  await expect(progress(page)).toHaveText("Saved")
  await publishPage(page)
  await expectLive(page, "Contact us")
  await close(page)
  await expect(editor(page)).toHaveCount(0)

  // The admin already has the list open.
  const menu = page.getByRole("navigation", { name: "Storefront" })
  await menu.getByRole("link", { name: "Form messages" }).click()
  await expect(page.getByText("No messages yet")).toBeVisible()

  const visitor = await context.newPage()
  await visitor.goto(`${process.env.BROWSER_TEST_STOREFRONT_URL}/contact-us`)
  await expect(
    visitor.getByRole("heading", { name: "Write to us" })
  ).toBeVisible()
  const box = (name: string) =>
    visitor.getByRole("textbox", { name, exact: true })
  await box("Name").fill("Ilze Kalniņa")
  await box("Email").fill("ilze@example.com")
  await box("Message").fill(text)
  await visitor.getByRole("button", { name: "Send" }).click()
  await expect(visitor.getByText("Thank you, we will write.")).toBeVisible()
  await visitor.close()

  // The page goes, and the message stays.
  await menu.getByRole("link", { name: "Pages" }).click()
  await page.getByRole("button", { name: "Actions for Contact us" }).click()
  await page.getByRole("menuitem", { name: "Delete" }).click()
  const prompt = page.getByRole("alertdialog")
  await prompt.getByRole("textbox").fill("Contact us")
  await prompt.getByRole("button", { name: "Delete" }).click()
  await expect(page.getByText("No pages yet")).toBeVisible()

  await menu.getByRole("link", { name: "Form messages" }).click()
  await page.getByRole("link", { name: "Ilze Kalniņa" }).click()
  const opened = page.getByRole("dialog", { name: "Ilze Kalniņa" })
  await expect(opened).toContainText("Contact us")
  await expect(opened.locator(".sfs-message-text")).toHaveText(text, {
    useInnerText: true,
  })
  await expect(
    opened.getByRole("link", { name: "Reply by email" })
  ).toHaveAttribute("href", "mailto:ilze@example.com")
  await opened.getByRole("button", { name: "Delete" }).click()
  await prompt.getByRole("button", { name: "Delete" }).click()
  await expect(page.getByText("No messages yet")).toBeVisible()
  expect(
    await sql("select id from storefront_studio_form_submission")
  ).toEqual([])
})
