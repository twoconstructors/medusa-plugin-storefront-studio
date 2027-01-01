/** The lists of posts and of their categories. */
import type { Page } from "@playwright/test"
import { CATEGORIES, makeCategory, makePost, POSTS } from "./blog"
import { ENTRIES } from "./editor"
import { storeImage } from "./images"
import { expect, openAdmin, PHONE, setLocales, signIn, test, titles } from "./test"

const actions = (page: Page, title: string) =>
  page.getByRole("button", { name: `Actions for ${title}`, exact: true })
const row = (page: Page, title: string) =>
  page.getByRole("row").filter({ has: actions(page, title) })
const columns = (page: Page) => page.getByRole("columnheader")

test("both lists begin empty, each with a way to the first one", async ({
  page,
}) => {
  await openAdmin(page, "/storefront/pages")
  const menu = page.getByRole("navigation", { name: "Storefront" })
  await menu.getByRole("link", { name: "Posts" }).click()
  await expect(page).toHaveURL(`/app${POSTS}`)
  await expect(page).toHaveTitle("Posts - Medusa")
  await expect(page.getByText("No posts yet")).toBeVisible()
  await expect(page.getByRole("link", { name: "Create post" })).toHaveAttribute(
    "href",
    `/app${POSTS}/create`
  )

  await menu.getByRole("link", { name: "Categories" }).click()
  await expect(page).toHaveURL(`/app${CATEGORIES}`)
  await expect(page).toHaveTitle("Categories - Medusa")
  await expect(
    page.getByText("Product categories stay under Products.")
  ).toBeVisible()
  await expect(page.getByText("No categories yet")).toBeVisible()
  await page.getByRole("link", { name: "Create category" }).click()
  await expect(page).toHaveURL(`/app${CATEGORIES}/create`)
})

test("posts are listed by date, with their categories, and found by one", async ({
  page,
  get,
  post,
}) => {
  await setLocales(get, post, "de-DE")
  try {
    const workshop = await makeCategory(post, "Workshop")
    const care = await makeCategory(post, "Care")
    const gone = await makeCategory(post, "Gone")
    const cover = await storeImage(page.request, "towel.png")
    await makePost(post, "Washing linen", {
      isLive: true,
      fields: {
        date: "2026-12-12",
        categories: [workshop],
        author: "Marta",
        cover,
      },
    })
    await makePost(post, "Setting a winter table", {})
    await makePost(post, "Mending a sleeve", {
      fields: { date: "2026-11-28", categories: [care, workshop, gone] },
    })
    const headers = await signIn(page.request)
    await page.request.delete(`${ENTRIES}/${gone}`, { headers })

    await openAdmin(page, POSTS)
    await expect(columns(page)).toHaveText([
      "Title",
      "Categories",
      "Status",
      "Translations",
      "Date",
      "Actions",
    ])
    await expect(titles(page)).toHaveText([
      "Setting a winter table",
      "Washing linen",
      "Mending a sleeve",
    ])
    const cells = (title: string) => row(page, title).getByRole("cell")
    await expect(cells("Washing linen").first()).toContainText("Marta")
    await expect(
      cells("Washing linen").first().getByRole("presentation")
    ).toHaveAttribute("src", /\/static\/.+\.png$/)
    await expect(cells("Mending a sleeve").first()).toContainText("No author")
    await expect(cells("Washing linen").nth(1)).toHaveText("Workshop")
    await expect(cells("Washing linen").nth(4)).toHaveText("12 Dec 2026")
    await expect(cells("Mending a sleeve").nth(1)).toHaveText(
      "Care, Workshop, Deleted category"
    )
    await expect(cells("Setting a winter table").nth(1)).toHaveText("None")
    await expect(cells("Setting a winter table").nth(4)).toHaveText(
      "Set on publish"
    )

    await page.getByRole("button", { name: "Add filter" }).click()
    await page.getByRole("menuitem", { name: "Categories" }).click()
    const search = page.getByRole("searchbox", { name: "Search categories" })
    await search.fill("nothing")
    await expect(page.getByText("Nothing matches your search.")).toBeVisible()
    await search.fill(" CAR")
    await expect(
      page.getByRole("button", { name: "Workshop", exact: true })
    ).toBeHidden()
    await page.getByRole("button", { name: "Care", exact: true }).click()
    await page.keyboard.press("Escape")
    await expect(titles(page)).toHaveText(["Mending a sleeve"])
    await expect(page).toHaveURL(`/app${POSTS}?category_id=${care}`)
    // The address alone is enough, and it stays when a post is opened.
    await page.reload()
    await expect(titles(page)).toHaveText(["Mending a sleeve"])
    await titles(page).first().click()
    await expect(page).toHaveURL(/posts\/sfentry_\w+\?category_id=/)
  } finally {
    await setLocales(get, post)
  }
})

test("categories are listed by name, with the number of their posts", async ({
  page,
  post,
  get,
}) => {
  const workshop = await makeCategory(post, "Workshop", {
    isLive: true,
    fields: { description: "How things are made" },
  })
  const care = await makeCategory(post, "Care")
  await makePost(post, "Washing linen", {
    isLive: true,
    fields: { categories: [workshop] },
  })
  await makePost(post, "Mending a sleeve", {
    fields: { categories: [workshop, care] },
  })
  await makeCategory(post, "Materials")

  await openAdmin(page, CATEGORIES)
  await expect(columns(page)).toHaveText([
    "Title",
    "Description",
    "Status",
    "Posts",
    "Actions",
  ])
  await expect(titles(page)).toHaveText(["Care", "Materials", "Workshop"])
  await expect(row(page, "Workshop").getByRole("cell")).toHaveText([
    /^Workshop\/blog\/categories\/workshop/,
    "How things are made",
    "Published",
    "2 posts",
    "",
  ])
  await expect(row(page, "Materials").getByRole("cell").nth(3)).toHaveText("None")

  await page.getByRole("link", { name: "2 posts in Workshop" }).click()
  await expect(page).toHaveURL(`/app${POSTS}?category_id=${workshop}`)
  await expect(titles(page)).toHaveText(["Mending a sleeve", "Washing linen"])
  await page.goBack()

  // A category goes at once, and its posts stay.
  await actions(page, "Workshop").click()
  await page.getByRole("menuitem", { name: "Delete" }).click()
  const dialog = page.getByRole("alertdialog")
  await expect(dialog).toContainText(
    /The category is in 2 posts\. They stay.*Visitors will get “page not found”/
  )
  await dialog.getByRole("textbox").fill("Workshop")
  await dialog.getByRole("button", { name: "Delete" }).click()
  await expect(titles(page)).toHaveText(["Care", "Materials"])
  const { count } = await get(`${ENTRIES}?type=post`)
  expect(count).toBe(2)
})

test("without the categories, the list says so only where it needs them", async ({
  page,
  post,
}) => {
  const care = await makeCategory(post, "Care")
  await makePost(post, "Washing linen", { fields: { categories: [care] } })
  const all = /entries\?.*type=post_category/
  await page.route(all, (route) =>
    route.fulfill({ status: 400, json: { message: "No" } })
  )
  await openAdmin(page, POSTS)
  await expect(row(page, "Washing linen")).toContainText("1 category")
  await page.goto(`/app${POSTS}?category_id=${care}`)
  await expect(
    page.getByText("The categories could not be loaded")
  ).toBeVisible()
  await page.unroute(all)
  await page.getByRole("button", { name: "Try again" }).click()
  await expect(titles(page)).toHaveText(["Washing linen"])
})

test("a category that was just made is never missing in the list of posts", async ({
  page,
  post,
}) => {
  await openAdmin(page, POSTS)
  await expect(page.getByText("No posts yet")).toBeVisible()
  const care = await makeCategory(post, "Care")
  await makePost(post, "Washing linen", { fields: { categories: [care] } })
  await makePost(post, "Another one")
  const menu = page.getByRole("navigation", { name: "Storefront" })
  await menu.getByRole("link", { name: "Categories" }).click()
  let answer = () => {}
  const isAnswered = new Promise<void>((resolve) => (answer = resolve))
  await page.route(/entries\?.*type=post_category.*limit=100/, async (route) => {
    await isAnswered
    await route.continue()
  })
  await page.getByRole("link", { name: "1 post in Care" }).click()
  await expect(page.getByText("Loading posts")).toBeAttached()
  await expect(titles(page)).toHaveCount(0)
  answer()
  await expect(titles(page)).toHaveText(["Washing linen"])
  await expect(row(page, "Washing linen")).toContainText("Care")
})

test("on a phone, both lists fit", async ({ page, post }) => {
  await page.setViewportSize(PHONE)
  const care = await makeCategory(post, "Care")
  await makePost(post, "Washing linen", { fields: { categories: [care] } })
  await openAdmin(page, POSTS)
  await expect(titles(page)).toHaveCount(1)
  for (const path of [POSTS, CATEGORIES]) {
    await page.goto(`/app${path}`)
    await expect(titles(page)).toHaveCount(1)
    // The table would move inside its room, and not the page.
    for (const room of ["html", ".sfs-table-room"]) {
      const { scroll, width } = await page.locator(room).evaluate((box) => ({
        scroll: box.scrollWidth,
        width: box.clientWidth,
      }))
      expect(scroll).toBeLessThanOrEqual(width)
    }
  }
})
