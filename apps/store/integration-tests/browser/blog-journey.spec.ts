/** A blog, from the editor to a visitor in two languages. */
import { CATEGORIES, makeCategory, makePost, POSTS } from "./blog"
import { button, editor, ENTRIES, expectLive, field, progress, publishPage, startingWith, tab } from "./editor"
import { picker, pickerButton, storeImage, tile } from "./images"
import { expect, openAdmin, setLocales, test } from "./test"

const DE = "de-DE"

test.beforeEach(({ get, post }) => setLocales(get, post, DE))
test.afterEach(({ get, post }) => setLocales(get, post))

test("a category and a post are written, previewed, translated and read", async ({
  page,
  request,
  context,
  post,
}) => {
  // The whole way, and eleven posts.
  test.slow()
  await storeImage(request, "towel.png", { alt: "Folded linen" })
  await openAdmin(page, `${CATEGORIES}/create`)
  await field(page, "Title").fill("Workshop")
  await field(page, "Description").fill("How things are made")
  const preview = editor(page).frameLocator("iframe")
  await expect(preview.getByText("How things are made")).toBeVisible()
  await publishPage(page)
  await expectLive(page, "Workshop")
  const category = page.url().split("/").pop()!

  await page.goto(`/app${POSTS}/create`)
  await field(page, "Title").fill("Washing linen")
  await field(page, "Excerpt").fill("New cloth shrinks.")
  await button(page, "Add image: Cover image").click()
  await tile(page, "towel.png").click()
  await pickerButton(page, "Use image").click()
  await expect(picker(page)).toBeHidden()
  await field(page, "Author").fill("Marta")
  await editor(page).getByLabel(/^Date/).fill("2026-12-12")
  await button(page, "Choose: Categories").click()
  await page.getByRole("button", { name: startingWith("Workshop") }).click()
  await page.keyboard.press("Escape")
  await button(page, "Add block").click()
  await page
    .getByRole("dialog", { name: "Add a block" })
    .getByRole("button", { name: /^Hero/ })
    .click()
  await field(page, "Heading").fill("Twice at sixty")
  await expect(progress(page)).toHaveText("Saved")
  await expect(preview.getByText("Twice at sixty")).toBeVisible()
  await expect(
    preview.getByText("Workshop · December 12, 2026 · Marta")
  ).toBeVisible()
  await expect(preview.getByRole("img", { name: "Folded linen" })).toBeVisible()

  await editor(page).getByRole("combobox", { name: "Language" }).click()
  await page.getByRole("option", { name: /^German/ }).click()
  await expect(
    editor(page).getByText(/^Date and categories are the same|^Categories and date are the same/)
  ).toBeVisible()
  await field(page, "Title").fill("Leinen waschen")
  await field(page, "Excerpt").fill("Neuer Stoff läuft ein.")
  await expect(preview.getByText("Neuer Stoff läuft ein.")).toBeVisible()
  await tab(page, "Settings").click()
  await expect(progress(page)).toHaveText("Saved")
  await publishPage(page)
  await expectLive(page, "Washing linen")

  // Ten more, which are older, so that the blog has a second page.
  for (let day = 10; day < 20; day++) {
    await makePost(post, `Older ${day}`, {
      isLive: true,
      fields: { date: `2026-11-${day}` },
    })
  }
  await makePost(post, "Not yet", {})

  const visitor = await context.newPage()
  const site = process.env.BROWSER_TEST_STOREFRONT_URL
  await visitor.goto(`${site}/blog`)
  const posts = visitor.locator(".posts h2 a")
  await expect(posts).toHaveCount(10)
  await expect(posts.first()).toHaveText("Washing linen")
  await expect(posts.nth(1)).toHaveText("Older 19")
  await expect(visitor.getByRole("link", { name: "Newer posts" })).toHaveCount(0)
  await visitor.getByRole("link", { name: "Older posts" }).click()
  await expect(visitor).toHaveURL(`${site}/blog?page=2`)
  await expect(posts).toHaveText(["Older 10"])
  await expect(visitor.getByRole("link", { name: "Older posts" })).toHaveCount(0)
  await visitor.getByRole("link", { name: "Newer posts" }).click()
  await expect(visitor).toHaveURL(`${site}/blog`)

  await posts.first().click()
  await expect(visitor).toHaveURL(`${site}/blog/washing-linen`)
  await expect(visitor).toHaveTitle(/^Washing linen/)
  await expect(
    visitor.getByText("Workshop · December 12, 2026 · Marta")
  ).toBeVisible()
  await expect(visitor.getByText("Twice at sixty")).toBeVisible()
  await visitor.getByRole("link", { name: "Workshop" }).click()
  await expect(visitor).toHaveURL(`${site}/blog/categories/workshop`)
  await expect(visitor.getByText("How things are made")).toBeVisible()
  await expect(posts).toHaveText(["Washing linen"])

  await visitor.goto(`${site}/de/blog`)
  await posts.filter({ hasText: "Leinen waschen" }).click()
  await expect(visitor).toHaveURL(`${site}/de/blog/washing-linen`)
  await expect(visitor.getByText("Neuer Stoff läuft ein.")).toBeVisible()
  await expect(visitor.getByText("12. Dezember 2026")).toBeVisible()
  await visitor.getByRole("link", { name: "Workshop" }).click()
  await expect(visitor).toHaveURL(`${site}/de/blog/categories/workshop`)
  await expect(posts).toHaveText(["Leinen waschen"])

  // Offline, the category is gone from the post and has no page.
  await post(`${ENTRIES}/${category}/unpublish`, {})
  await visitor.goto(`${site}/blog/washing-linen`)
  await expect(
    visitor.getByText("December 12, 2026 · Marta")
  ).toBeVisible()
  await expect(visitor.getByRole("link", { name: "Workshop" })).toHaveCount(0)
  for (const address of [
    "blog/categories/workshop",
    "blog/not-yet",
    "blog/none",
    "blog?page=0",
    "blog?page=3",
    "blog?page=x",
    "xx/blog",
  ]) {
    const answer = await visitor.goto(`${site}/${address}`)
    expect(answer?.status(), address).toBe(404)
  }
  await visitor.close()
})

test("a blog without posts says so", async ({ page, post }) => {
  await makeCategory(post, "Care", { isLive: true })
  const site = process.env.BROWSER_TEST_STOREFRONT_URL
  for (const address of ["blog", "blog/categories/care"]) {
    await page.goto(`${site}/${address}`)
    await expect(page.getByText("There are no posts here yet.")).toBeVisible()
  }
})
