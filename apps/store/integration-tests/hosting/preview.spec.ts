/** The live preview with the admin and the storefront on two public addresses. */
import { expect, test, type Page } from "@playwright/test"
import {
  button,
  editor,
  ENTRIES,
  field,
  OWN_ADDRESS,
  PATH,
  progress,
  publishPage,
  toggle,
} from "../browser/editor"
import { fillLogin, signIn } from "../browser/test"

const admin = () => process.env.HOSTING_ADMIN_URL!
const storefront = () => process.env.HOSTING_STOREFRONT_URL!
const user = () => ({
  email: process.env.HOSTING_ADMIN_EMAIL!,
  password: process.env.HOSTING_ADMIN_PASSWORD!,
})

test.use({ baseURL: async ({}, use) => use(admin()) })

const heading = (page: Page) =>
  editor(page).frameLocator("iframe").getByRole("heading")
const previewFrame = (page: Page) =>
  page.frames().find((frame) => frame.url().startsWith(storefront()))!

/** Creates a page with a Hero in the editor, and gives back its id. */
async function writePage(page: Page, title: string): Promise<string> {
  await page.goto(`/app${PATH}/create`)
  await fillLogin(page, user())
  await field(page, "Title").pressSequentially(title)
  await button(page, "Add block").click()
  await page
    .getByRole("dialog", { name: "Add a block" })
    .getByRole("button", { name: "Hero" })
    .click()
  await field(page, "Heading").pressSequentially("Linen made")
  await expect(heading(page)).toHaveText("Linen made")
  await expect(page).toHaveURL(OWN_ADDRESS)
  return page.url().split("/").at(-1)!
}

test("what is typed appears in the preview, and is live after a publish", async ({
  page,
}) => {
  for (const url of [admin(), storefront()]) {
    expect(new URL(url).protocol).toBe("https:")
  }
  expect(new URL(admin()).host).not.toBe(new URL(storefront()).host)

  await writePage(page, "About us")
  await previewFrame(page).evaluate(() => {
    document.body.dataset.isSame = "true"
  })
  await field(page, "Heading").pressSequentially(" in Riga")
  await expect(heading(page)).toHaveText("Linen made in Riga")
  // It was refreshed, and not loaded again.
  await expect(
    editor(page).frameLocator("iframe").locator("body")
  ).toHaveAttribute("data-is-same", "true")

  const address = `${storefront()}/about-us`
  expect((await page.request.get(address)).status()).toBe(404)
  await publishPage(page)
  await expect(
    editor(page).getByText("Published", { exact: true })
  ).toBeVisible()
  await page.goto(address)
  await expect(page.getByRole("heading")).toHaveText("Linen made in Riga")
})

test("the token is renewed, and the preview goes on with the new one", async ({
  page,
}) => {
  await page.clock.install()
  await writePage(page, "Token")
  const first = previewFrame(page).url()

  // The server's clock is the real one, so the first token would still do. That
  // the page has the new one is what its address says.
  await page.clock.fastForward("09:00")
  await page.clock.fastForward("02:00")
  await expect.poll(() => previewFrame(page).url()).not.toBe(first)

  await toggle(page, "Hero: Linen made").waitFor()
  await field(page, "Heading").fill("After")
  await expect(heading(page)).toHaveText("After")
  await expect(progress(page)).toHaveText("Saved")
})

test("only the admin can show the preview page in a frame", async ({
  page,
  request,
}) => {
  const headers = await signIn(request, user())
  const { entry } = await (
    await request.post(ENTRIES, {
      headers,
      data: {
        type: "page",
        title: "Secret",
        slug: "secret",
        blocks: [{ type: "hero", fields: { heading: "Not published yet" } }],
      },
    })
  ).json()
  const { token } = await (
    await request.post(`${ENTRIES}/${entry.id}/preview-token`, {
      headers,
      data: {},
    })
  ).json()
  const query = new URLSearchParams({ type: "page", id: entry.id, token })
  const address = `${storefront()}/preview?${query}`

  // A host can add headers of its own, or change these.
  const answer = await request.get(address)
  expect(answer.status()).toBe(200)
  expect(await answer.text()).toContain("Not published yet")
  const sent = answer.headers()
  expect(sent["content-security-policy"]).toBe(`frame-ancestors ${admin()}`)
  expect(sent["referrer-policy"]).toBe("no-referrer")
  expect(sent["x-robots-tag"]).toContain("noindex")
  expect(sent["cache-control"]).toContain("no-store")

  const refused = page.waitForEvent("console", (message) =>
    message.text().includes("frame-ancestors")
  )
  await page.goto("https://example.com")
  await page.evaluate((src) => {
    document.body.append(
      Object.assign(document.createElement("iframe"), { src })
    )
  }, address)
  await refused
  await expect.poll(() => page.frames()[1]!.url()).toMatch(/^chrome-error:/)
  await expect(
    page.frameLocator("iframe").getByText("Not published yet")
  ).toHaveCount(0)
})
