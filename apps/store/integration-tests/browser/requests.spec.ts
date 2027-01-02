/** What the admin loads, when it does so again, and what it does without an answer. */
import type { Page } from "@playwright/test"
import { ENTRIES, expectLive, field, PATH, publishPage } from "./editor"
import { expect, openAdmin, setLocales, test, titles } from "./test"

/** Goes to another screen as a link does, so that what is loaded already stays. */
const goTo = (page: Page, path: string) =>
  page.evaluate((path) => {
    history.pushState(null, "", `/app${path}`)
    window.dispatchEvent(new PopStateEvent("popstate"))
  }, path)

/** The paths that are asked for from now on. */
const watchRequests = (page: Page): string[] => {
  const paths: string[] = []
  page.on("request", (request) => {
    const { pathname } = new URL(request.url())
    if (pathname.startsWith("/admin/")) {
      paths.push(`${request.method()} ${pathname}`)
    }
  })
  return paths
}

test.describe("with Medusa's translations", () => {
  test.beforeEach(({ get, post }) => setLocales(get, post, "de-DE"))
  test.afterEach(({ get, post }) => setLocales(get, post))

  test("Medusa's own screen of them is up to date after a publish", async ({
    page,
    post,
  }) => {
    const { entry } = await post(ENTRIES, {
      type: "page",
      title: "About us",
      slug: "about-us",
      translations: { "de-DE": { title: { value: "Über uns" } } },
    })
    const statistics = "**/admin/translations/statistics*"
    const first = page.waitForResponse(statistics)
    await openAdmin(page, "/settings/translations")
    await first
    const requests = watchRequests(page)
    const again = () =>
      requests.filter((path) => path === "GET /admin/translations/statistics")

    // Nothing has changed, and Medusa keeps what it knows for a while.
    await goTo(page, `${PATH}/${entry.id}`)
    await expect(field(page, "Title")).toHaveValue("About us")
    await goTo(page, "/settings/translations")
    await expect(
      page.getByRole("heading", { name: "Translations" }).first()
    ).toBeVisible()
    expect(again()).toEqual([])

    await goTo(page, `${PATH}/${entry.id}`)
    await publishPage(page)
    await expectLive(page, "About us")
    const second = page.waitForResponse(statistics)
    await goTo(page, "/settings/translations")
    await second
  })
})

test("a change loads again only what it touched", async ({ page, post }) => {
  const { entry } = await post(ENTRIES, {
    type: "page",
    title: "About us",
    slug: "about-us",
  })
  await openAdmin(page, PATH)
  await expect(titles(page)).toHaveText(["About us"])
  const requests = watchRequests(page)
  await page.getByRole("button", { name: "Actions for About us" }).click()
  await page.getByRole("menuitem", { name: "Duplicate" }).click()
  await expect(titles(page)).toHaveCount(2)
  await page.waitForLoadState("networkidle")
  expect(requests).toEqual([
    `POST ${ENTRIES}/${entry.id}/duplicate`,
    `GET ${ENTRIES}`,
  ])
})

test("without a connection, a list says so, and is there when it is back", async ({
  page,
  post,
}) => {
  await post(ENTRIES, { type: "page", title: "About us", slug: "about-us" })
  await post("/admin/content/redirects", { path: "/old", url: "/new" })
  // The screens have to be there, because only their requests are to fail.
  await openAdmin(page, "/storefront/redirects")
  await expect(page.getByRole("link", { name: "/old" })).toBeVisible()
  const content = "**/admin/content/**"
  await page.route(content, (route) => route.abort())
  await page.evaluate(() => window.dispatchEvent(new Event("offline")))

  await goTo(page, PATH)
  await expect(page.getByText("The pages could not be loaded")).toBeVisible()

  await page.unroute(content)
  await page.evaluate(() => window.dispatchEvent(new Event("online")))
  await expect(titles(page)).toHaveText(["About us"])
})
