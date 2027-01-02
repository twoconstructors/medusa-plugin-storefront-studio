import type { Locator, Page } from "@playwright/test"
import { expect, openAdmin, PHONE, test, titles } from "./test"

const PATH = "/storefront/pages"
const LIST = "**/admin/content/entries?*"

const addFilter = (page: Page) =>
  page.getByRole("button", { name: "Add filter" })
const clearAll = (page: Page) => page.getByRole("button", { name: "Clear all" })
const search = (page: Page) => page.getByRole("searchbox", { name: "Search" })
/** A filter that is on. */
const chip = (page: Page, name: string) =>
  page.getByRole("group", { name, exact: true })
const query = (page: Page) =>
  Object.fromEntries(new URL(page.url()).searchParams)

/** Opens a filter that is not on yet, and gives back its options. */
async function openFilter(page: Page, name: string) {
  await addFilter(page).click()
  await page.getByRole("menuitem", { name }).click()
  return page.getByRole("dialog", { name })
}

/** Turns on options of a filter, and closes it. */
async function filterBy(page: Page, name: string, ...options: string[]) {
  const filter = await openFilter(page, name)
  for (const option of options) {
    await filter.getByRole("button", { name: option, exact: true }).click()
  }
  await page.keyboard.press("Escape")
  await expect(filter).toBeHidden()
}

/** Clicks each of them, before the page can show what the first click did. */
async function clickAtOnce(...buttons: Locator[]) {
  const elements = await Promise.all(
    buttons.map((button) => button.elementHandle())
  )
  await buttons[0]!
    .page()
    .evaluate(
      (elements) =>
        elements.forEach((element) => (element as HTMLElement).click()),
      elements
    )
}

/**
 * The pause after typing no longer ends by itself, but with a click on the
 * button that this gives back.
 */
async function holdSearch(page: Page) {
  await page.evaluate((delay) => {
    const { setTimeout } = window
    window.setTimeout = ((run: () => void, ms?: number) => {
      if (ms !== delay) {
        return setTimeout(run, ms)
      }
      const button = document.createElement("button")
      button.id = "end-pause"
      button.onclick = run
      document.body.append(button)
      return 0
    }) as typeof window.setTimeout
  }, 300)
  return page.locator("#end-pause")
}

type Post = (path: string, body: object) => Promise<any>

const create = async (post: Post, title: string, more: object = {}) =>
  (await post("/admin/content/entries", { type: "page", title, ...more })).entry
    .id as string

async function createLive(post: Post, title: string) {
  const id = await create(post, title, { slug: title.toLowerCase() })
  await post(`/admin/content/entries/${id}/publish`, { revision: 1 })
  return id
}

test("a filter by status finds one or several", async ({ page, post }) => {
  await create(post, "Draft")
  await createLive(post, "Live")
  const changed = await createLive(post, "Old")
  await post(`/admin/content/entries/${changed}`, {
    revision: 1,
    title: "Changed",
    slug: "changed",
  })
  await openAdmin(page, PATH)
  await expect(titles(page)).toHaveText(["Changed", "Live", "Draft"])

  const filter = await openFilter(page, "Status")
  await expect(filter.getByRole("button")).toHaveText([
    "Draft",
    "Published",
    "Unpublished changes",
    "Scheduled",
    "Schedule failed",
  ])
  await filter.getByRole("button", { name: "Draft" }).click()
  await expect(titles(page)).toHaveText(["Draft"])
  await expect(chip(page, "Status")).toHaveText("StatusisDraft")

  await filter.getByRole("button", { name: "Unpublished changes" }).click()
  await expect(titles(page)).toHaveText(["Changed", "Draft"])
  expect(query(page)).toEqual({ status: "draft,changed" })
  await page.keyboard.press("Escape")

  // Its value opens the options again.
  await chip(page, "Status")
    .getByRole("button", { name: "Draft, Unpublished changes" })
    .click()
  await expect(filter.getByRole("button", { pressed: true })).toHaveText([
    "Draft",
    "Unpublished changes",
  ])
  await filter.getByRole("button", { name: "Draft" }).click()
  await expect(titles(page)).toHaveText(["Changed"])
  await filter.getByRole("button", { name: "Unpublished changes" }).click()
  await expect(titles(page)).toHaveCount(3)
  expect(query(page)).toEqual({})
  await page.keyboard.press("Escape")
  await expect(chip(page, "Status")).toBeHidden()
})

test("a filter by sales channel finds its pages and those for all", async ({
  page,
  post,
}) => {
  const ids: string[] = []
  for (const name of ["Shop, big", "Web"]) {
    ids.push(
      (await post("/admin/sales-channels", { name })).sales_channel.id
    )
  }
  await create(post, "None", { sales_channel_ids: [] })
  await create(post, "Shop", { sales_channel_ids: [ids[0]] })
  await create(post, "Web", { sales_channel_ids: [ids[1]] })
  await create(post, "All")
  await openAdmin(page, PATH)

  await filterBy(page, "Sales channel", "Web")

  await expect(titles(page)).toHaveText(["All", "Web"])
  await expect(chip(page, "Sales channel")).toHaveText("Sales channelisWeb")
  expect(query(page)).toEqual({ sales_channel_id: ids[1] })

  // The list waits for the channels, which say whether the filter counts.
  await page.reload()
  await expect(titles(page)).toHaveText(["All", "Web"])
  await expect(chip(page, "Sales channel")).toHaveText("Sales channelisWeb")
})

test("with one sales channel, there is no filter for it", async ({
  page,
  post,
}) => {
  await create(post, "Page", { sales_channel_ids: [] })
  await openAdmin(page, `${PATH}?sales_channel_id=sc_1`)
  await expect(titles(page)).toHaveText(["Page"])

  await addFilter(page).click()

  await expect(page.getByRole("menuitem")).toHaveText([
    "Status",
    "Created",
    "Edited",
  ])
})

test.describe("dates", () => {
  // 9 hours before UTC, so that a day in UTC would find other pages.
  test.use({ timezoneId: "Asia/Tokyo" })

  test.beforeEach(async ({ page, post, sql }) => {
    for (const [title, created, edited] of [
      ["Today", "2026-12-23T00:00+09", "2026-12-23T09:00+09"],
      ["Yesterday", "2026-12-22T23:59+09", "2026-12-23T08:00+09"],
      ["Autumn", "2026-10-20T00:00+09", "2026-12-16T00:00+09"],
      ["Old", "2024-01-01T00:00+09", "2026-12-15T23:59+09"],
    ]) {
      const id = await create(post, title!)
      await sql(
        "update storefront_studio_entry set created_at = $1 where id = $2",
        [created, id]
      )
      await sql(
        `update storefront_studio_entry_version set updated_at = $1
         where entry_id = $2 and status = 'draft'`,
        [edited, id]
      )
    }
    await page.clock.setFixedTime("2026-12-23T12:00+09:00")
    await openAdmin(page, PATH)
    await expect(titles(page)).toHaveCount(4)
  })

  test("a filter by the time of creation or edit takes a period", async ({
    page,
  }) => {
    const filter = await openFilter(page, "Created")
    for (const [option, value, found] of [
      ["Today", "today", ["Today"]],
      ["Last 7 days", "7d", ["Today", "Yesterday"]],
      ["Last 30 days", "30d", ["Today", "Yesterday"]],
      ["Last 90 days", "90d", ["Today", "Yesterday", "Autumn"]],
      ["Last 12 months", "365d", ["Today", "Yesterday", "Autumn"]],
    ] as const) {
      await filter.getByRole("button", { name: option }).click()
      await expect(titles(page)).toHaveText(found)
      await expect(chip(page, "Created")).toHaveText(`Created${option}`)
      expect(query(page)).toEqual({ created_at: value })
    }
    await page.keyboard.press("Escape")
    await chip(page, "Created")
      .getByRole("button", { name: "Remove filter Created" })
      .click()
    await expect(titles(page)).toHaveCount(4)

    await filterBy(page, "Edited", "Last 7 days")
    await expect(titles(page)).toHaveText(["Today", "Yesterday", "Autumn"])
    expect(query(page)).toEqual({ updated_at: "7d" })
  })

  test("a filter by date takes days of one's own, the last included", async ({
    page,
  }) => {
    const filter = await openFilter(page, "Created")
    await filter.getByRole("button", { name: "Custom" }).click()
    const type = async (end: string, digits: string) => {
      await filter
        .getByRole("group", { name: end, exact: true })
        .getByRole("spinbutton", { name: /month/ })
        .first()
        .click()
      await page.keyboard.type(digits)
    }

    await type("To", "12222026")
    await expect(titles(page)).toHaveText(["Yesterday", "Autumn", "Old"])
    await expect(chip(page, "Created")).toHaveText("CreatedUntil 22 Dec 2026")
    expect(query(page)).toEqual({ created_at: "..2026-12-22" })

    await type("From", "10202026")
    await expect(titles(page)).toHaveText(["Yesterday", "Autumn"])
    await expect(chip(page, "Created")).toHaveText(
      "Created20 Oct 2026 - 22 Dec 2026"
    )

    // After a reload, the days are still in the calendars.
    await page.reload()
    await expect(titles(page)).toHaveText(["Yesterday", "Autumn"])
    await chip(page, "Created").getByRole("button").first().click()
    await filter.getByRole("button", { name: "Clear date" }).last().click()
    await expect(titles(page)).toHaveText(["Today", "Yesterday", "Autumn"])
    await expect(chip(page, "Created")).toHaveText("CreatedFrom 20 Oct 2026")
    expect(query(page)).toEqual({ created_at: "2026-10-20.." })

    // A day from the calendar does not close the filter.
    await filter.getByRole("button", { name: "Calendar From" }).click()
    await page.getByRole("button", { name: /October 21, 2026/ }).click()
    await expect(titles(page)).toHaveText(["Today", "Yesterday"])
    await expect(filter).toBeVisible()
  })
})

test("two filters both count, and go one by one or together", async ({
  page,
  post,
}) => {
  await create(post, "Draft")
  await createLive(post, "Live")
  await openAdmin(page, PATH)

  await filterBy(page, "Status", "Published")
  await filterBy(page, "Created", "Today")
  await expect(titles(page)).toHaveText(["Live"])
  expect(query(page)).toEqual({ status: "published", created_at: "today" })

  await page.getByRole("button", { name: "Remove filter Status" }).click()
  await expect(titles(page)).toHaveText(["Live", "Draft"])
  await expect(chip(page, "Status")).toBeHidden()
  await expect(chip(page, "Created")).toBeVisible()

  await filterBy(page, "Status", "Draft")
  await expect(titles(page)).toHaveText(["Draft"])
  await clearAll(page).click()
  await expect(titles(page)).toHaveText(["Live", "Draft"])
  await expect(chip(page, "Created")).toBeHidden()
  await expect(chip(page, "Status")).toBeHidden()
  await expect(clearAll(page)).toBeHidden()
  expect(query(page)).toEqual({})
})

test("a slow answer never replaces a later one", async ({ page, post }) => {
  await create(post, "Contact")
  await create(post, "About")
  await openAdmin(page, PATH)
  await expect(titles(page)).toHaveCount(2)
  let answerSlowOne = () => {}
  const isAnswered = new Promise<void>((resolve) => (answerSlowOne = resolve))
  const isAsked: string[] = []
  await page.route(LIST, async (route) => {
    const text = new URL(route.request().url()).searchParams.get("q") ?? ""
    isAsked.push(text)
    if (text === "a") {
      await isAnswered
    }
    await route.continue()
  })

  await search(page).pressSequentially("a")
  await expect.poll(() => isAsked).toEqual(["a"])
  await search(page).pressSequentially("bout")
  await expect(titles(page)).toHaveText(["About"])
  const slow = page.waitForResponse((answer) => answer.url().includes("q=a&"))
  answerSlowOne()
  await (await slow).finished()

  // Nothing is left to wait for, so give a wrong list the time to appear.
  await page.waitForTimeout(500)
  await expect(titles(page)).toHaveText(["About"])
  await expect(search(page)).toHaveValue("about")
  // The pauses between the letters were too short for a search.
  expect(isAsked).toEqual(["a", "about"])
  expect(query(page)).toEqual({ q: "about" })
})

test("a filter chosen while a search waits is kept", async ({ page, post }) => {
  await create(post, "About")
  await createLive(post, "Abroad")
  await openAdmin(page, `${PATH}?status=draft`)
  await expect(titles(page)).toHaveText(["About"])

  await search(page).pressSequentially("ab")
  await clearAll(page).click()

  await expect(titles(page)).toHaveText(["Abroad", "About"])
  await expect.poll(() => query(page)).toEqual({ q: "ab" })
})

// The address has a change at once, but the page shows it a little later. The
// second of each pair is made in between, as a slow computer lets it happen.
test.describe("two changes at once both count", () => {
  test.beforeEach(async ({ page, post }) => {
    await create(post, "Draft")
    await createLive(post, "Live")
    await openAdmin(page, PATH)
    await expect(titles(page)).toHaveCount(2)
  })

  test("two options of a filter", async ({ page }) => {
    const filter = await openFilter(page, "Status")

    await clickAtOnce(
      filter.getByRole("button", { name: "Draft" }),
      filter.getByRole("button", { name: "Published", exact: true })
    )

    await expect(chip(page, "Status")).toHaveText("StatusisDraft, Published")
    expect(query(page)).toEqual({ status: "draft,published" })

    // They are one step back, as when they are chosen one by one.
    await page.keyboard.press("Escape")
    await expect(filter).toBeHidden()
    await page.goBack()
    await expect(chip(page, "Status")).toBeHidden()
    expect(query(page)).toEqual({})
  })

  test("both days of a filter by date", async ({ page }) => {
    await page.goto(`/app${PATH}?created_at=2026-10-20..2026-12-22`)
    await chip(page, "Created").getByRole("button").first().click()
    const clear = page
      .getByRole("dialog", { name: "Created" })
      .getByRole("button", { name: "Clear date" })

    await clickAtOnce(clear.first(), clear.last())

    await expect(titles(page)).toHaveCount(2)
    expect(query(page)).toEqual({})
  })

  test("the field and the direction of the sorting", async ({ page }) => {
    await page.getByRole("button", { name: "Sort" }).click()

    await clickAtOnce(
      page.getByRole("menuitemradio", { name: "Title" }),
      page.getByRole("menuitemradio", { name: "Ascending" })
    )

    await expect(titles(page)).toHaveText(["Draft", "Live"])
    expect(query(page)).toEqual({ order: "title" })
  })

  for (const isSearchFirst of [false, true]) {
    test(`the sorting and a search, the ${
      isSearchFirst ? "search" : "sorting"
    } first`, async ({ page }) => {
      const endPause = await holdSearch(page)
      await search(page).fill("i")
      await page.getByRole("button", { name: "Sort" }).click()
      const both = [
        page.getByRole("menuitemradio", { name: "Title" }),
        endPause,
      ]

      await clickAtOnce(...(isSearchFirst ? both.reverse() : both))

      await expect(titles(page)).toHaveText(["Live"])
      expect(query(page)).toEqual({ q: "i", order: "-title" })
      await page.keyboard.press("Escape")
      await expect(search(page)).toHaveValue("i")
    })
  }

  test("a search and going back", async ({ page }) => {
    const endPause = await holdSearch(page)
    await search(page).fill("i")

    await endPause.evaluate((button: HTMLElement) => {
      const { state } = history
      const address = location.href
      button.click()
      // As `history.back()` does, which the browser would do only later.
      history.replaceState(state, "", address)
      dispatchEvent(new PopStateEvent("popstate", { state }))
    })

    await expect(search(page)).toHaveValue("")
    await expect(titles(page)).toHaveCount(2)
    expect(query(page)).toEqual({})
  })
})

test("a page turned before a new filter is shown does not count", async ({
  page,
  post,
}) => {
  for (let number = 1; number <= 41; number++) {
    await create(post, `Page ${number}`)
  }
  await openAdmin(page, PATH)
  const next = page.getByRole("button", { name: "Next" })
  await expect(titles(page)).toHaveCount(20)
  const filter = await openFilter(page, "Status")

  await clickAtOnce(filter.getByRole("button", { name: "Draft" }), next)

  await expect(chip(page, "Status")).toHaveText("StatusisDraft")
  await expect(titles(page).first()).toHaveText("Page 41")
  expect(query(page)).toEqual({ status: "draft" })

  // Two clicks on one page turn it once, and are one step back.
  await page.keyboard.press("Escape")
  await clickAtOnce(next, next)
  await expect(titles(page).first()).toHaveText("Page 21")
  await page.goBack()
  await expect(titles(page).first()).toHaveText("Page 41")
})

test("a search that waits does not hold back a link", async ({
  page,
  post,
}) => {
  await create(post, "About")
  await openAdmin(page, PATH)
  await expect(titles(page)).toHaveCount(1)
  // The other page's code, which is loaded on the first visit.
  let answer = () => {}
  const isAnswered = new Promise<void>((resolve) => (answer = resolve))
  let isAsked = false
  await page.route("**/*.js", async (route) => {
    isAsked = true
    await isAnswered
    await route.continue()
  })

  await search(page).fill("a")
  await page.getByRole("link", { name: "Orders" }).click()
  await expect.poll(() => isAsked).toBe(true)
  // Longer than the pause of the search.
  await page.waitForTimeout(500)
  answer()

  await expect(page).toHaveURL(/\/app\/orders$/)
})

test("the list is sorted both ways", async ({ page, post, sql }) => {
  for (const [title, created] of [
    ["banana", "2026-01-03"],
    ["Cherry", "2026-01-01"],
    ["apple", "2026-01-02"],
  ]) {
    const id = await create(post, title!)
    await sql(
      "update storefront_studio_entry set created_at = $1 where id = $2",
      [created, id]
    )
  }
  await openAdmin(page, PATH)
  await expect(titles(page)).toHaveText(["apple", "Cherry", "banana"])

  await page.getByRole("button", { name: "Sort" }).click()
  const choice = (name: string) => page.getByRole("menuitemradio", { name })
  await expect(choice("Edited")).toBeChecked()
  await expect(choice("Descending")).toBeChecked()

  // The menu stays open, for the field and the direction.
  for (const [name, order, sorted] of [
    ["Title", "-title", ["Cherry", "banana", "apple"]],
    ["Ascending", "title", ["apple", "banana", "Cherry"]],
    ["Created", "created_at", ["Cherry", "apple", "banana"]],
    ["Descending", "-created_at", ["banana", "apple", "Cherry"]],
    ["Edited", undefined, ["apple", "Cherry", "banana"]],
    ["Ascending", "updated_at", ["banana", "Cherry", "apple"]],
  ] as const) {
    await choice(name).click()
    await expect(titles(page)).toHaveText(sorted)
    expect(query(page).order).toBe(order)
  }
})

test("a change of what is listed goes back to the first page", async ({
  page,
  post,
}) => {
  for (let number = 1; number <= 21; number++) {
    await create(post, `Page ${number}`)
  }
  await openAdmin(page, `${PATH}?offset=20`)
  await expect(titles(page)).toHaveText(["Page 1"])
  const goToSecond = async () => {
    await page.getByRole("button", { name: "Next" }).click()
    await expect(titles(page)).toHaveCount(1)
  }

  await filterBy(page, "Status", "Draft")
  await expect(titles(page)).toHaveCount(20)
  expect(query(page)).toEqual({ status: "draft" })

  await goToSecond()
  await search(page).fill("page")
  await expect(titles(page)).toHaveCount(20)
  expect(query(page)).toEqual({ status: "draft", q: "page" })

  await goToSecond()
  await clearAll(page).click()
  await expect(titles(page)).toHaveCount(20)
  expect(query(page)).toEqual({ q: "page" })
})

test("a reload and going back keep the list", async ({ page, post }) => {
  await createLive(post, "Contact")
  await createLive(post, "About")
  await create(post, "Another")
  await openAdmin(page, PATH)
  await expect(titles(page)).toHaveCount(3)
  await filterBy(page, "Status", "Published", "Unpublished changes")
  await search(page).fill("a")
  // The filter alone gives the same list, and the steps back need this order.
  await expect
    .poll(() => query(page))
    .toEqual({ status: "published,changed", q: "a" })
  await expect(titles(page)).toHaveText(["About", "Contact"])
  await page.getByRole("button", { name: "Sort" }).click()
  await page.getByRole("menuitemradio", { name: "Title" }).click()
  await page.keyboard.press("Escape")
  await expect(titles(page)).toHaveText(["Contact", "About"])
  const isKept = async () => {
    await expect(titles(page)).toHaveText(["Contact", "About"])
    await expect(chip(page, "Status")).toContainText("Published, Unpublished")
    await expect(search(page)).toHaveValue("a")
  }

  await page.reload()
  await isKept()
  await page.getByRole("link", { name: "Orders" }).click()
  await expect(page).toHaveURL(/\/app\/orders$/)
  await page.goBack()
  await isKept()

  // Each step back undoes one of the three.
  await page.goBack()
  await expect(titles(page)).toHaveText(["About", "Contact"])
  await page.goBack()
  await expect(search(page)).toHaveValue("")
  expect(query(page)).toEqual({ status: "published,changed" })
  await page.goBack()
  await expect(titles(page)).toHaveCount(3)
  await expect(chip(page, "Status")).toBeHidden()
  await page.goForward()
  await page.goForward()
  await expect(search(page)).toHaveValue("a")
  await expect(titles(page)).toHaveText(["About", "Contact"])
})

test("values that do not exist are ignored", async ({ page, post }) => {
  await post("/admin/sales-channels", { name: "Web" })
  await create(post, "Draft")
  await createLive(post, "Live")
  const nothing = new URLSearchParams({
    status: "live",
    sales_channel_id: "sc_deleted",
    created_at: "2026-02-30..",
    updated_at: "yesterday",
    order: "-slug",
    offset: "-20",
    color: "red",
  })

  await openAdmin(page, `${PATH}?${nothing}`)

  await expect(titles(page)).toHaveText(["Live", "Draft"])
  await expect(clearAll(page)).toBeHidden()

  // The API could not take the day after it.
  await page.goto(`/app${PATH}?created_at=..9999-12-31`)
  await expect(titles(page)).toHaveCount(2)
  await expect(clearAll(page)).toBeHidden()

  // One that exists still counts, and so does its next change.
  await page.goto(`/app${PATH}?status=live,draft`)
  await expect(titles(page)).toHaveText(["Draft"])
  await expect(chip(page, "Status")).toHaveText("StatusisDraft")
  await chip(page, "Status").getByRole("button", { name: "Draft" }).click()
  await page.getByRole("button", { name: "Published", exact: true }).click()
  await expect(titles(page)).toHaveCount(2)
  expect(query(page)).toEqual({ status: "draft,published" })
})

test("no results are not an empty store", async ({ page, post }) => {
  await openAdmin(page, PATH)
  await expect(page.getByText("No pages yet")).toBeVisible()
  await expect(addFilter(page)).toBeHidden()

  await create(post, "About")
  await page.goto(`/app${PATH}?q=contact`)

  await expect(page.getByText("No results")).toBeVisible()
  await expect(page.getByText("No pages yet")).toBeHidden()
  await expect(
    page.getByRole("link", { name: "Create", exact: true })
  ).toBeVisible()
  await search(page).fill("")
  await expect(titles(page)).toHaveText(["About"])
})

for (const [next, wrong] of [
  ["", "No pages yet"],
  ["about", "No results"],
]) {
  test(`after no results, "${wrong}" waits for the answer to "${next}"`, async ({
    page,
    post,
  }) => {
    await create(post, "About")
    // Loads the whole admin again, so no other list is in its cache.
    await openAdmin(page, `${PATH}?q=contact`)
    await expect(page.getByText("No results")).toBeVisible()
    let answer = () => {}
    const isAnswered = new Promise<void>((resolve) => (answer = resolve))
    await page.route(LIST, async (route) => {
      await isAnswered
      await route.continue()
    })

    await search(page).fill(next!)

    await expect.poll(() => query(page)).toEqual(next ? { q: next } : {})
    await expect(page.getByText("Loading pages")).toBeVisible()
    await expect(page.getByText(wrong!)).toBeHidden()
    answer()
    await expect(titles(page)).toHaveText(["About"])
  })
}

test("a filter by sales channel needs the channels", async ({ page, post }) => {
  const { sales_channel } = await post("/admin/sales-channels", { name: "Web" })
  await create(post, "None", { sales_channel_ids: [] })
  await create(post, "Web", { sales_channel_ids: [sales_channel.id] })
  const CHANNELS = "**/admin/sales-channels?*"
  await page.route(CHANNELS, (route) =>
    route.fulfill({ status: 500, json: {} })
  )
  await openAdmin(page, PATH)
  await expect(titles(page)).toHaveText(["Web", "None"])

  // Not every page, as if the filter was not in the address.
  await page.goto(`/app${PATH}?sales_channel_id=${sales_channel.id}`)
  const alert = page.getByRole("alert")
  await expect(alert).toContainText("The sales channels could not be loaded")
  await expect(titles(page)).toHaveCount(0)

  await page.unroute(CHANNELS)
  await page.getByRole("button", { name: "Try again" }).click()
  await expect(titles(page)).toHaveText(["Web"])
  await expect(chip(page, "Sales channel")).toHaveText("Sales channelisWeb")
  await expect(alert).toBeHidden()
})

test("the keyboard alone is enough", async ({ page, post }) => {
  await create(post, "Draft")
  await createLive(post, "Live")
  await openAdmin(page, PATH)
  await expect(titles(page)).toHaveCount(2)
  const press = async (...keys: string[]) => {
    for (const key of keys) {
      await page.keyboard.press(key)
    }
  }
  const status = page.getByRole("dialog", { name: "Status" })

  await addFilter(page).focus()
  await press("Enter")
  await expect(page.getByRole("menuitem", { name: "Status" })).toBeFocused()
  await press("Enter")
  await expect(status.getByRole("button", { name: "Draft" })).toBeFocused()

  // Closed without a choice, it is as if it was never opened.
  await press("Escape")
  await expect(addFilter(page)).toBeFocused()
  await expect(chip(page, "Status")).toBeHidden()

  await press("Enter")
  await expect(page.getByRole("menuitem", { name: "Status" })).toBeFocused()
  await press("Enter")
  await expect(status.getByRole("button", { name: "Draft" })).toBeFocused()
  await press("ArrowDown", "Enter")
  await expect(titles(page)).toHaveText(["Live"])
  await press("Escape")
  await expect(
    chip(page, "Status").getByRole("button", { name: "Published" })
  ).toBeFocused()

  await press("Tab")
  await expect(
    page.getByRole("button", { name: "Remove filter Status" })
  ).toBeFocused()
  await press("Enter")
  await expect(titles(page)).toHaveCount(2)
  await expect(addFilter(page)).toBeFocused()

  await press("Tab")
  await expect(search(page)).toBeFocused()
  await page.keyboard.type("dr")
  await expect(titles(page)).toHaveText(["Draft"])
  await expect(search(page)).toBeFocused()
  await press("Escape")
  await expect(titles(page)).toHaveCount(2)

  await press("Tab")
  await expect(page.getByRole("button", { name: "Sort" })).toBeFocused()
  await press("Enter")
  await expect(page.getByRole("menuitemradio", { name: "Title" })).toBeFocused()
  await press("Enter")
  await expect(titles(page)).toHaveText(["Live", "Draft"])
  expect(query(page)).toEqual({ order: "-title" })
  await press("Escape")
  await expect(page.getByRole("button", { name: "Sort" })).toBeFocused()
})

test("on a phone, the bar is as wide as the screen", async ({ page, post }) => {
  await createLive(post, "Live")
  await page.setViewportSize(PHONE)
  await openAdmin(page, PATH)
  await expect(titles(page)).toHaveCount(1)
  const top = async (one: ReturnType<typeof search>) =>
    (await one.boundingBox())!.y
  const sort = page.getByRole("button", { name: "Sort" })
  expect(await top(sort)).toBe(await top(addFilter(page)))

  await filterBy(page, "Status", "Draft", "Published", "Unpublished changes")

  // Search and sorting are below the filters, and nothing is cut off.
  expect(await top(sort)).toBeGreaterThan(await top(addFilter(page)))
  for (const one of [chip(page, "Status"), sort]) {
    const box = (await one.boundingBox())!
    expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width)
  }
})
