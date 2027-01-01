/** The editors of a post and of a category, and links to both. */
import type { Page } from "@playwright/test"
import { CATEGORIES, makeCategory, makePost, POSTS } from "./blog"
import { button, changesDialog, close, editor, ENTRIES, expectExamples, expectLive, field, progress, publishSummary, startingWith, summary, tab } from "./editor"
import { item, PATH as MENUS, test } from "./menus"
import { expect, openAdmin, PHONE, setLocales, signIn, titles } from "./test"

/** As a browser in the time zone of the tests writes its day. */
const today = (page: Page) =>
  page.evaluate(() => {
    const now = new Date()
    const two = (number: number) => String(number).padStart(2, "0")
    return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`
  })
const date = (page: Page) => editor(page).getByLabel(/^Date/)
const chosen = (page: Page) =>
  editor(page).getByRole("list", { name: "Categories" }).getByRole("listitem")
const choices = (page: Page) =>
  page.getByRole("dialog", { name: "Categories", exact: true })
const choice = (page: Page, name: string) =>
  choices(page).getByRole("button", { name: startingWith(name) })
const draftOf = async (
  get: (path: string) => Promise<any>,
  id: string
): Promise<any> => (await get(`${ENTRIES}/${id}`)).entry.draft

test.describe("far from the server's day", () => {
  // Fourteen hours after UTC or eleven before it: the day is another one than there.
  test.use({
    timezoneId:
      new Date().getUTCHours() >= 10 ? "Pacific/Kiritimati" : "Pacific/Pago_Pago",
  })

  test("a post is written, gets its categories and its date, and goes live", async ({
    page,
    post,
    get,
  }) => {
    const workshop = await makeCategory(post, "Workshop", { isLive: true })
    const care = await makeCategory(post, "Care")
    await makeCategory(post, "Materials")
    await openAdmin(page, `${POSTS}/create`)
    await expect(field(page, "Title")).toHaveAttribute(
      "placeholder",
      "Give the post a title"
    )
    await field(page, "Title").fill("Washing linen")
    const labels = await editor(page)
      .getByRole("tabpanel")
      .locator("label, h2")
      .allInnerTexts()
    expect(labels.map((text) => text.replace(/\s*\(optional\)/, ""))).toEqual([
      "Title",
      "Excerpt",
      "Cover image",
      "Categories",
      "Author",
      "Date",
      "Blocks",
    ])
    await expect(field(page, "Excerpt")).toHaveAccessibleDescription(
      "Shown in the post list and under the title"
    )
    await field(page, "Excerpt").fill("New cloth shrinks.")
    await field(page, "Author").fill("Marta")
    await expect(date(page)).toHaveAccessibleDescription(
      "Set on publish"
    )
    // Its address follows the title, and is under Settings from the start.
    await tab(page, "Settings").click()
    await expect(field(page, "Address")).toHaveValue("/washing-linen")
    await expect(field(page, "Address")).toHaveAccessibleDescription(
      "Visitors find it at /blog/washing-linen"
    )
    await tab(page, "Content").click()

    await button(page, "Choose: Categories").click()
    await choice(page, "Workshop").click()
    await choice(page, "Care").click()
    await expect(choice(page, "Care")).toHaveAttribute("aria-pressed", "true")
    await choices(page).getByRole("searchbox").fill("mat")
    await expect(choices(page).getByRole("button")).toHaveText([
      "MaterialsDraft",
      "Create a category",
    ])
    await choices(page).getByRole("searchbox").fill("zzz")
    await expect(choices(page)).toContainText("No category matches your search")
    await page.keyboard.press("Escape")
    await expect(button(page, "Edit: Categories")).toBeFocused()
    await expect(chosen(page)).toHaveText(["Workshop", "Care"])
    await expect(progress(page)).toHaveText("Saved")
    await expect(page).toHaveURL(/\/posts\/sfentry_\w+$/)
    const id = page.url().split("/").pop()!

    await button(page, "Publish").click()
    await expect(
      summary(page).getByRole("region", { name: "This post goes live" })
    ).toContainText("/blog/washing-linenWhere visitors find it")
    await expect(summary(page)).toContainText("so it gets today’s")
    await expect(summary(page)).toContainText("Workshop and Care")
    await publishSummary(page)
    await expectLive(page, "Washing linen")
    // The day is there without a reload, and is no change of its own.
    const day = await today(page)
    expect(day).not.toBe(new Date().toISOString().slice(0, 10))
    await expect(date(page)).toHaveValue(day)
    expect((await draftOf(get, id)).fields).toMatchObject({
      excerpt: "New cloth shrinks.",
      author: "Marta",
      date: day,
      categories: [workshop, care],
    })
    await button(page, "Undo").click()
    await expect(chosen(page)).toHaveText(["Workshop"])
    await expect(date(page)).toHaveValue(day)
    await expect(progress(page)).toHaveText("Saved")

    await close(page)
    await expect(page).toHaveURL(`/app${POSTS}`)
    await expect(titles(page)).toHaveText(["Washing linen"])
  })
})

test("categories are taken out, undone, and named in the summary", async ({
  page,
  post,
  get,
}) => {
  const ids: string[] = []
  for (const title of ["Care", "Materials", "Workshop"]) {
    ids.push(await makeCategory(post, title, { isLive: true }))
  }
  const id = await makePost(post, "Washing linen", {
    isLive: true,
    fields: { date: "2026-12-12", categories: ids },
  })
  await openAdmin(page, `${POSTS}/${id}`)
  await button(page, "Remove Materials").click()
  await expect(chosen(page)).toHaveText(["Care", "Workshop"])
  await expect(button(page, "Remove Workshop")).toBeFocused()
  await button(page, "Undo").click()
  await expect(chosen(page)).toHaveText(["Care", "Materials", "Workshop"])
  await expect(button(page, "Edit: Categories")).toBeFocused()

  for (const title of ["Workshop", "Materials", "Care"]) {
    await button(page, `Remove ${title}`).click()
  }
  await expect(button(page, "Choose: Categories")).toBeFocused()
  await page.keyboard.press("Enter")
  await choice(page, "Materials").click()
  await page.keyboard.press("Escape")
  await date(page).fill("")
  await expect(date(page)).toHaveAccessibleDescription(
    "Left empty, it goes back to the date that was published last Choose a date"
  )
  await date(page).fill("2027-01-31")
  await button(page, "Publish").click()
  await expect(summary(page)).toContainText("DateChanged")
  await expect(summary(page)).toContainText("CategoriesChanged")
  await publishSummary(page)
  await expectLive(page, "Washing linen")
  expect((await draftOf(get, id)).fields).toMatchObject({
    date: "2027-01-31",
    categories: [ids[1]],
  })
})

test("what was not saved is named, also the categories", async ({
  page,
  post,
  get,
}) => {
  const care = await makeCategory(post, "Care")
  const id = await makePost(post, "Washing linen")
  await openAdmin(page, `${POSTS}/${id}`)
  await button(page, "Choose: Categories").waitFor()
  const { revision } = await draftOf(get, id)
  await post(`${ENTRIES}/${id}`, { revision, title: "Theirs" })
  await button(page, "Choose: Categories").click()
  await choice(page, "Care").click()
  await expect(changesDialog(page).getByRole("listitem")).toHaveText([
    /^Categories.*Care/,
  ])
  expect((await draftOf(get, id)).fields.categories).not.toContain(care)
})

test("a category that is gone is shown as deleted, and stops no publish", async ({
  page,
  post,
  get,
}) => {
  const care = await makeCategory(post, "Care")
  const gone = await makeCategory(post, "Workshop")
  const id = await makePost(post, "Washing linen", {
    fields: { categories: [gone, care] },
  })
  await page.request.delete(`${ENTRIES}/${gone}`, {
    headers: await signIn(page.request),
  })
  await openAdmin(page, `${POSTS}/${id}`)
  await expect(chosen(page)).toHaveText(["Deleted category", "Care"])
  await button(page, "Publish").click()
  await publishSummary(page)
  await expectLive(page, "Washing linen")
  await expect(chosen(page)).toHaveText(["Care"])
  expect((await draftOf(get, id)).fields.categories).toEqual([care])
})

test("a category that was made in another window can be chosen at once", async ({
  page,
  post,
}) => {
  const id = await makePost(post, "Washing linen")
  await openAdmin(page, `${POSTS}/${id}`)
  await button(page, "Choose: Categories").click()
  await expect(choices(page)).toContainText("No categories yet")
  await page.keyboard.press("Escape")
  await makeCategory(post, "Care")
  await button(page, "Choose: Categories").click()
  await choice(page, "Care").click()
  await expect(chosen(page)).toHaveText(["Care"])
})

test("a category is made while a post is written, and is chosen at once", async ({
  page,
  post,
  get,
}) => {
  await makeCategory(post, "Care", { isLive: true })
  const id = await makePost(post, "Washing linen")
  await openAdmin(page, `${POSTS}/${id}`)
  await button(page, "Choose: Categories").click()
  await expect(choice(page, "Care")).toHaveAccessibleName("Care 0 posts")
  // What was looked for and is not there is what it is called.
  await choices(page).getByRole("searchbox").fill("Recipes")
  await button(page, "Create a category").click()
  const name = page.getByRole("textbox", { name: "Name of the new category" })
  await expect(name).toHaveValue("Recipes")
  await name.fill("  ")
  await name.press("Enter")
  await expect(name).toBeVisible()
  await name.fill("Recipes for the table")
  await name.press("Enter")
  await expect(chosen(page)).toHaveText(["Recipes for the table"])
  await expect(choices(page).getByRole("searchbox")).toBeFocused()
  await expect(choice(page, "Recipes for the table")).toHaveAccessibleName(
    "Recipes for the table Draft"
  )
  const { entries } = await get(`${ENTRIES}?type=post_category&q=recipes`)
  expect(entries).toMatchObject([
    { status: "draft", draft: { slug: "recipes-for-the-table" } },
  ])
  await expect
    .poll(async () => (await draftOf(get, id)).fields.categories)
    .toEqual([entries[0].id])

  // One with this name exists already, and is not made twice.
  await button(page, "Create a category").click()
  await name.fill("care")
  await name.press("Enter")
  await expect(chosen(page)).toHaveText(["Recipes for the table", "Care"])
  await expect(choice(page, "Care")).toHaveCount(1)

  // Nor is one whose answer was lost, and what was chosen meanwhile stays.
  let answer = () => {}
  const answered = new Promise<void>((resolve) => (answer = resolve))
  await page.route(/\/admin\/content\/entries$/, async (route) => {
    if (route.request().method() !== "POST") {
      return route.fallback()
    }
    await route.fetch()
    await answered
    await route.abort()
  })
  await button(page, "Create a category").click()
  await name.fill("Guides")
  await name.press("Enter")
  await page.keyboard.press("Escape")
  await button(page, "Remove Care").click()
  answer()
  await expect(chosen(page)).toHaveText(["Recipes for the table", "Guides"])
  const made = await get(`${ENTRIES}?type=post_category&q=guides`)
  expect(made.entries).toHaveLength(1)
})

test("a category says how many posts it has, and leads to them", async ({
  page,
  post,
}) => {
  const care = await makeCategory(post, "Care")
  await openAdmin(page, `${CATEGORIES}/${care}`)
  await expect(editor(page)).toContainText("No posts yet")
  await makePost(post, "Washing linen", { fields: { categories: [care] } })
  await makePost(post, "Something else")
  await page.reload()
  await expect(editor(page)).toContainText("1 post")
  await editor(page).getByRole("link", { name: "Show posts" }).click()
  await expect(titles(page)).toHaveText(["Washing linen"])
})

test("without the names of the categories, they stay and can be asked for again", async ({
  page,
  post,
}) => {
  const care = await makeCategory(post, "Care")
  const id = await makePost(post, "Washing linen", {
    fields: { categories: [care] },
  })
  const all = /entries\?.*type=post_category/
  await page.route(all, (route) =>
    route.fulfill({ status: 400, json: { message: "No" } })
  )
  await openAdmin(page, `${POSTS}/${id}`)
  await expect(chosen(page)).toHaveText(["Unknown category"])
  await page.unroute(all)
  await button(page, "Try again").click()
  await expect(chosen(page)).toHaveText(["Care"])
})

test("the author and the date are side by side, and below each other on a phone", async ({
  page,
  post,
}) => {
  const id = await makePost(post, "Washing linen")
  await openAdmin(page, `${POSTS}/${id}`)
  const left = async () =>
    Promise.all(
      [field(page, "Author"), date(page)].map(
        async (part) => (await part.boundingBox())?.x
      )
    )
  await expect(date(page)).toBeVisible()
  const [author, day] = await left()
  expect(day).toBeGreaterThan(author!)
  await page.setViewportSize(PHONE)
  await expect.poll(async () => new Set(await left()).size).toBe(1)
})

test("a category has its description, its languages and no blocks", async ({
  page,
  post,
  get,
}) => {
  await setLocales(get, post, "de-DE")
  try {
    await openAdmin(page, `${CATEGORIES}/create`)
    await expectExamples(page, "Give the category a title", "/guides")
    await field(page, "Title").fill("Workshop")
    await field(page, "Description").fill("How things are made")
    await expect(
      editor(page).getByRole("heading", { name: "Blocks" })
    ).toHaveCount(0)
    await expect(progress(page)).toHaveText("Saved")
    await editor(page).getByRole("combobox", { name: "Language" }).click()
    await page.getByRole("option", { name: /^German/ }).click()
    await field(page, "Title").fill("Werkstatt")
    await field(page, "Description").fill("Wie etwas entsteht")
    await tab(page, "Settings").click()
    await expect(progress(page)).toHaveText("Saved")
    await button(page, "Publish").click()
    await expect(summary(page)).toContainText(
      "/blog/categories/workshopWhere visitors find it"
    )
    await publishSummary(page)
    await expectLive(page, "Workshop")
    const id = page.url().split("/").pop()!
    expect((await draftOf(get, id)).translations).toMatchObject({
      "de-DE": {
        title: { value: "Werkstatt" },
        fields: { description: { value: "Wie etwas entsteht" } },
      },
    })
  } finally {
    await setLocales(get, post)
  }
})

test("a block and a menu lead to a post and to a category", async ({
  page,
  post,
  get,
  makeMenu,
}) => {
  const linen = await makePost(post, "Washing linen", { isLive: true })
  const care = await makeCategory(post, "Care")
  const { entry } = await post(ENTRIES, {
    type: "page",
    title: "Home",
    slug: "home",
    blocks: [{ type: "hero", fields: { heading: "Visit", button_label: "Go" } }],
  })
  await openAdmin(page, `/storefront/pages/${entry.id}`)
  await button(page, "Open Hero: Visit").click()
  await button(page, "Choose what it leads to: Button link").click()
  const drawer = page.getByRole("dialog", { name: "Choose a link" })
  const pick = async (kind: string, search: string, title: string) => {
    await drawer.getByRole("combobox", { name: "Links to" }).click()
    await page.getByRole("option", { name: kind, exact: true }).click()
    const found = drawer.getByRole("searchbox", { name: kind, exact: true })
    await expect(found).toHaveAttribute("placeholder", search)
    await found.fill(title.slice(0, 3))
    await drawer.getByRole("button", { name: startingWith(title) }).click()
  }
  await pick("Post category", "Search categories", "Care")
  await expect(drawer).toContainText("Not published, so visitors don’t see it yet")
  await pick("Post", "Search posts", "Washing linen")
  await expect(drawer).toContainText("/blog/washing-linen")
  await drawer.getByRole("button", { name: "Save" }).click()
  await expect(progress(page)).toHaveText("Saved")
  expect((await draftOf(get, entry.id)).blocks[0].fields.button_link).toBe(
    `post:${linen}`
  )

  const menu = await makeMenu("Main menu", {
    items: [item("", `post:${linen}`), item("", `post_category:${care}`)],
  })
  await page.goto(`/app${MENUS}/${menu}`)
  const rows = page.locator(".sfs-menu-item")
  await expect(rows.first()).toContainText("/blog/washing-linen")
  await expect(rows.last()).toContainText("Hidden: category isn’t published")
  await expect(page.locator(".sfs-menu-kind")).toHaveText([
    "Post",
    "Post category",
  ])
})
