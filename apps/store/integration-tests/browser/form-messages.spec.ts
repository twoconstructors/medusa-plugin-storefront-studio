/** The list of what visitors wrote, and one message over it. */
import type { Page } from "@playwright/test"
import { closeX, tapHeight } from "./editor"
import { bar, selectPage, selectRow } from "./selection"
import { expect, openAdmin, PHONE, setLocales, test as base } from "./test"

const PATH = "/storefront/messages"
const MESSAGES = "**/admin/content/form-messages"
const DE = "de-DE"

type Values = {
  email?: string
  message?: string
  entry_title?: string
  locale?: string
  sales_channel_id?: string
  /** With its time zone. */
  created_at?: string
}

const test = base.extend<{
  /** Stores a message that a visitor could have sent, and gives back its id. */
  addMessage: (name: string, values?: Values) => Promise<string>
  addChannel: (name: string) => Promise<string>
}>({
  addMessage: async ({ sql }, use) => {
    let count = 0
    await use(async (name, values = {}) => {
      const id = `sfmessage_${++count}`
      const row = {
        id,
        // Nothing asks whether the page is still there.
        entry_id: "sfentry_gone",
        entry_type: "page",
        block_id: "sfcontact_gone",
        entry_title: "Contact us",
        email: `${name.split(" ")[0].toLowerCase()}@example.com`,
        message: `Hello from ${name}`,
        created_at: new Date().toISOString(),
        ...values,
        name,
      }
      const columns = Object.keys(row)
      await sql(
        `insert into storefront_studio_form_submission (${columns.join(", ")})
         values (${columns.map((_, index) => `$${index + 1}`).join(", ")})`,
        Object.values(row)
      )
      return id
    })
  },
  addChannel: async ({ post }, use) => {
    await use(
      async (name) =>
        (await post("/admin/sales-channels", { name })).sales_channel.id
    )
  },
})

/** The names in the list, each of which opens its message. */
const names = (page: Page) => page.locator("tbody .sfs-title > a")
const link = (page: Page, name: string) =>
  names(page).and(page.getByRole("link", { name, exact: true }))
const cells = (page: Page, name: string) =>
  page.getByRole("row").filter({ has: page.getByRole("link", { name, exact: true }) }).getByRole("cell").and(page.locator(":not(.sfs-select-column)"))
/** Without the one of the checkboxes. */
const columns = (page: Page) =>
  page.locator("th:not(.sfs-select-column)")
const drawer = (page: Page, name: string) =>
  page.getByRole("dialog", { name, exact: true })
const prompt = (page: Page) => page.getByRole("alertdialog")
const query = (page: Page) =>
  Object.fromEntries(new URL(page.url()).searchParams)
/** What the open message says about itself, with a term before each. */
const facts = (page: Page) => page.getByRole("dialog").locator("dt, dd")

async function filterBy(page: Page, name: string, option: string) {
  await page.getByRole("button", { name: "Add filter" }).click()
  await page.getByRole("menuitem", { name }).click()
  const filter = page.getByRole("dialog", { name })
  await filter.getByRole("button", { name: option, exact: true }).click()
  await page.keyboard.press("Escape")
  await expect(filter).toBeHidden()
}

test.use({ timezoneId: "Europe/Riga" })

test("without messages, the list says where they come from", async ({
  page,
}) => {
  await openAdmin(page, PATH)

  await expect(page).toHaveTitle("Form messages - Medusa")
  await expect(
    page.getByRole("heading", { name: "No messages yet" })
  ).toBeVisible()
  await expect(
    page.getByText("When a visitor sends a contact form on one of your pages")
  ).toBeVisible()
  await expect(page.getByRole("searchbox")).toHaveCount(0)
  await expect(
    page
      .getByRole("navigation", { name: "Storefront" })
      .getByRole("link", { name: "Form messages" })
  ).toHaveAttribute("aria-current", "page")
})

test("the list has what visitors sent, the last one first", async ({
  page,
  addMessage,
  addChannel,
}) => {
  const web = await addChannel("Web")
  await addMessage("Jonas", {
    created_at: "2025-11-20T09:05+02",
    sales_channel_id: "sc_deleted",
    entry_title: "",
  })
  await addMessage("Ilze", {
    created_at: "2026-12-22T17:36+02",
    message: "Do you still make\n\nthe striped cushion?",
    sales_channel_id: web,
  })
  await addMessage("Anna", { created_at: "2026-12-23T09:12+02" })
  await page.clock.setFixedTime("2026-12-23T12:00+02:00")
  await openAdmin(page, PATH)

  await expect(columns(page)).toHaveText([
    "Name",
    "Email",
    "Message",
    "Page",
    "Sales channel",
    "Received",
  ])
  await expect(names(page)).toHaveText(["Anna", "Ilze", "Jonas"])
  const shown = async (name: string) =>
    (await cells(page, name).allInnerTexts()).slice(1)
  expect(await shown("Anna")).toEqual([
    "anna@example.com",
    "Hello from Anna",
    "Contact us",
    "Unknown",
    "Today, 09:12",
  ])
  expect(await shown("Ilze")).toEqual([
    "ilze@example.com",
    "Do you still make the striped cushion?",
    "Contact us",
    "Web",
    "Yesterday, 17:36",
  ])
  expect(await shown("Jonas")).toEqual([
    "jonas@example.com",
    "Hello from Jonas",
    "Untitled",
    "Deleted sales channel",
    "20 Nov 2025, 09:05",
  ])
})

test("the list says how long messages are kept, when they are not for good", async ({
  page,
  addMessage,
}) => {
  await addMessage("Anna")
  await openAdmin(page, PATH)
  await expect(names(page)).toHaveText(["Anna"])
  await expect(page.getByText("is deleted for good after")).toHaveCount(0)

  // The store of these tests keeps them.
  await page.route(`${MESSAGES}?*`, async (route) => {
    const response = await route.fetch()
    await route.fulfill({
      response,
      json: { ...(await response.json()), keep_days: 30 },
    })
  })
  await page.reload()
  await expect(
    page.getByText("Each is deleted for good after 30 days.")
  ).toBeVisible()
})

test("a store with one sales channel does not name it", async ({
  page,
  addMessage,
}) => {
  const id = await addMessage("Anna")
  await openAdmin(page, PATH)

  await expect(columns(page)).toHaveText([
    "Name",
    "Email",
    "Message",
    "Page",
    "Received",
  ])
  await page.getByRole("button", { name: "Add filter" }).click()
  await expect(page.getByRole("menuitem")).toHaveText(["Received"])
  await page.keyboard.press("Escape")

  await link(page, "Anna").click()
  await expect(page).toHaveURL(`/app${PATH}/${id}`)
  await expect(drawer(page, "Anna").locator("dt")).toHaveText([
    "Email",
    "Received",
    "Sent from",
  ])
})

test("search, filters and sorting survive a reload and an open message", async ({
  page,
  addMessage,
  addChannel,
}) => {
  const web = await addChannel("Web")
  const old = new Date(Date.now() - 40 * 86_400_000).toISOString()
  await addMessage("Zane", { sales_channel_id: web, message: "A towel" })
  await addMessage("Bruno", { sales_channel_id: web, message: "Two TOWELS" })
  await addMessage("Carla", { sales_channel_id: web, message: "A shirt" })
  await addMessage("Dace", { message: "A towel" })
  await addMessage("Edgars", {
    sales_channel_id: web,
    message: "A towel",
    created_at: old,
  })
  await openAdmin(page, PATH)

  await filterBy(page, "Sales channel", "Web")
  await expect(names(page)).toHaveText(["Carla", "Bruno", "Zane", "Edgars"])
  await filterBy(page, "Received", "Last 7 days")
  await expect(names(page)).toHaveText(["Carla", "Bruno", "Zane"])
  await page.getByRole("searchbox", { name: "Search" }).fill("towel")
  await expect(names(page)).toHaveText(["Bruno", "Zane"])
  await page.getByRole("button", { name: "Sort" }).click()
  const choice = (name: string) => page.getByRole("menuitemradio", { name })
  await expect(choice("Received")).toBeChecked()
  await choice("Name").click()
  await expect(names(page)).toHaveText(["Zane", "Bruno"])
  await page.keyboard.press("Escape")
  const chosen = {
    sales_channel_id: web,
    created_at: "7d",
    q: "towel",
    order: "-name",
  }
  expect(query(page)).toEqual(chosen)

  await page.reload()
  await expect(names(page)).toHaveText(["Zane", "Bruno"])
  await link(page, "Bruno").click()
  await expect(drawer(page, "Bruno")).toBeVisible()
  expect(query(page)).toEqual(chosen)
  await page.keyboard.press("Escape")
  await expect(drawer(page, "Bruno")).toBeHidden()
  await expect(link(page, "Bruno")).toBeFocused()
  expect(query(page)).toEqual(chosen)
  await expect(names(page)).toHaveText(["Zane", "Bruno"])

  await page.getByRole("searchbox", { name: "Search" }).fill("nothing")
  await expect(page.getByText("No results")).toBeVisible()
})

test("a message is read by its address, with where it came from", async ({
  page,
  get,
  post,
  addMessage,
  addChannel,
}) => {
  const web = await addChannel("Web")
  const text = "Do you still make it?\n\nIn blue, <b>please</b>?"
  const id = await addMessage("Ilze Kalniņa", {
    email: "ilze+shop&co@example.com",
    message: text,
    created_at: "2026-12-22T12:04+02",
    sales_channel_id: web,
    locale: DE,
  })
  const plain = await addMessage("Anna")
  await setLocales(get, post, "en-US", DE)
  try {
    await openAdmin(page, `${PATH}/${id}`)

    const ilze = drawer(page, "Ilze Kalniņa")
    await expect(ilze.locator(".sfs-message-text")).toHaveText(text, {
      useInnerText: true,
    })
    // The tab does not name the visitor, because a browser keeps it.
    await expect(page).toHaveTitle("Contact form message - Medusa")
    await expect(facts(page)).toHaveText([
      "Email",
      "ilze+shop&co@example.com",
      "Received",
      "22 December 2026, 12:04",
      "Sent from",
      "Contact us, in German (Germany)",
      "Sales channel",
      "Web",
    ])
    await expect(ilze).toContainText("This message holds personal data.")
    for (const name of ["Reply by email", "ilze+shop&co@example.com"]) {
      await expect(ilze.getByRole("link", { name })).toHaveAttribute(
        "href",
        "mailto:ilze%2Bshop%26co@example.com"
      )
    }

    // By its address, there is still a list to go back to.
    await closeX(ilze).click()
    await expect(page).toHaveURL(`/app${PATH}`)
    await expect(link(page, "Ilze Kalniņa")).toBeFocused()

    await page.goto(`/app${PATH}/${plain}`)
    await expect(facts(page).nth(5)).toHaveText(
      /^Contact us, in English/
    )
    await expect(facts(page).last()).toHaveText("Unknown")
  } finally {
    await setLocales(get, post)
  }
})

test("a message that is gone says so, and leads back", async ({ page }) => {
  await openAdmin(page, `${PATH}/sfmessage_gone`)

  await expect(page.getByRole("dialog")).toContainText(
    "This message doesn’t exist"
  )
  await page.getByRole("button", { name: "Show all messages" }).click()
  await expect(page).toHaveURL(`/app${PATH}`)
  await expect(page.locator(":focus")).toHaveText("Form messages")
})

test("a message is deleted for good, after a question", async ({
  page,
  sql,
  addMessage,
}) => {
  await addMessage("Anna", { created_at: "2026-12-01T10:00+02" })
  await addMessage("Ilze")
  await openAdmin(page, PATH)
  // The drawer does not come back to say that its message is gone.
  await page.evaluate(() => {
    const seen = window as unknown as { wasSeen?: boolean }
    const look = () => {
      const failure = document.querySelector('[role="dialog"] [role="alert"]')
      seen.wasSeen ||= !!failure?.checkVisibility({ visibilityProperty: true })
      requestAnimationFrame(look)
    }
    look()
  })
  await link(page, "Ilze").click()
  const remove = drawer(page, "Ilze").getByRole("button", { name: "Delete" })

  await remove.click()
  await expect(prompt(page)).toHaveAccessibleName("Delete this message?")
  await expect(prompt(page)).toContainText(
    "The message from Ilze and their email address are deleted for good."
  )
  await prompt(page).getByRole("button", { name: "Cancel" }).click()
  await expect(prompt(page)).toBeHidden()
  await expect(remove).toBeFocused()

  await remove.click()
  await prompt(page).getByRole("button", { name: "Delete" }).click()
  await expect(page.getByText("The message was deleted")).toBeVisible()
  await expect(page).toHaveURL(`/app${PATH}`)
  await expect(names(page)).toHaveText(["Anna"])
  await expect(page.locator(":focus")).toHaveText("Form messages")
  expect(
    await page.evaluate(() => (window as { wasSeen?: boolean }).wasSeen)
  ).toBe(false)
  expect(
    await sql("select name from storefront_studio_form_submission")
  ).toEqual([{ name: "Anna" }])
})

test("a delete that fails says so, and one whose answer is lost is done", async ({
  page,
  sql,
  addMessage,
}) => {
  const id = await addMessage("Ilze")
  const stored = () => sql("select id from storefront_studio_form_submission")
  await openAdmin(page, `${PATH}/${id}`)
  await drawer(page, "Ilze").getByRole("button", { name: "Delete" }).click()
  const confirm = prompt(page).getByRole("button", { name: "Delete" })

  // It does not arrive.
  const isDelete = (method: string) => method === "DELETE"
  await page.route(`${MESSAGES}/${id}`, (route) =>
    isDelete(route.request().method())
      ? route.abort("connectionreset")
      : route.fallback()
  )
  await confirm.click()
  await expect(prompt(page).getByRole("alert")).toContainText(
    "Check your connection"
  )
  expect(await stored()).toHaveLength(1)
  await page.unroute(`${MESSAGES}/${id}`)

  // It does, and only its answer is lost.
  await page.route(`${MESSAGES}/${id}`, async (route) => {
    if (!isDelete(route.request().method())) {
      return route.fallback()
    }
    await route.fetch()
    await route.abort("connectionreset")
  })
  await confirm.click()
  await expect(page.getByText("The message was deleted")).toBeVisible()
  await expect(page.getByText("No messages yet")).toBeVisible()
  expect(await stored()).toEqual([])
})

test("a role that may not see messages is told why", async ({
  page,
  addMessage,
}) => {
  const id = await addMessage("Ilze")
  await page.route(/\/admin\/content\/form-messages/, (route) =>
    route.fulfill({
      status: 403,
      json: { type: "forbidden", message: "customer:read" },
    })
  )
  await openAdmin(page, PATH)
  const why = "Your role in Medusa may not see customers"

  await expect(page.getByRole("alert")).toContainText(why)
  await expect(page.getByRole("alert")).not.toContainText("customer:read")
  await page.goto(`/app${PATH}/${id}`)
  await expect(page.getByRole("dialog")).toContainText(why)
})

test("a role that may read messages but not delete them is told why", async ({
  page,
  addMessage,
}) => {
  const id = await addMessage("Ilze")
  await page.route(`${MESSAGES}/${id}`, (route) =>
    route.request().method() === "DELETE"
      ? route.fulfill({
          status: 403,
          json: { type: "forbidden", message: "customer:delete" },
        })
      : route.fallback()
  )
  await openAdmin(page, `${PATH}/${id}`)
  await drawer(page, "Ilze").getByRole("button", { name: "Delete" }).click()
  await prompt(page).getByRole("button", { name: "Delete" }).click()

  await expect(prompt(page).getByRole("alert")).toHaveText(
    /Your role in Medusa may not delete customers/
  )
  await prompt(page).getByRole("button", { name: "Cancel" }).click()
  await expect(drawer(page, "Ilze")).toBeVisible()
})

test("a message that someone else deleted leaves the list too", async ({
  page,
  sql,
  addMessage,
}) => {
  await addMessage("Anna")
  const id = await addMessage("Ilze")
  await openAdmin(page, PATH)
  await expect(names(page)).toHaveCount(2)
  await sql("delete from storefront_studio_form_submission where id = $1", [id])

  await link(page, "Ilze").click()
  await page.getByRole("button", { name: "Show all messages" }).click()
  await expect(names(page)).toHaveText(["Anna"])
})

test("several messages are deleted after one question", async ({
  page,
  sql,
  addMessage,
}) => {
  for (const [index, name] of ["Anna", "Ilze", "Jonas", "Mia"].entries()) {
    await addMessage(name, { created_at: `2026-12-2${8 - index}T10:00Z` })
  }
  await openAdmin(page, PATH)
  await expect(bar(page)).toHaveCount(0)
  await selectRow(page, "Ilze").click()
  await selectRow(page, "Mia").click()
  await expect(bar(page)).toContainText("2 selected")
  await expect(selectPage(page)).toBeChecked({ indeterminate: true })

  // The keys of the bar reach nothing behind a message.
  await link(page, "Anna").click()
  await expect(bar(page)).toHaveCount(0)
  await page.keyboard.press("d")
  await expect(prompt(page)).toHaveCount(0)
  await page.keyboard.press("Escape")

  const remove = bar(page).getByRole("button", { name: "Delete" })
  await expect(remove).toBeEnabled()
  await page.keyboard.press("d")
  await expect(prompt(page)).toContainText("Delete 2 messages?")
  await prompt(page).getByRole("button", { name: "Cancel" }).click()
  await expect(remove).toBeFocused()

  await remove.click()
  await prompt(page).getByRole("button", { name: "Delete" }).click()
  await expect(page.getByText("2 messages were deleted")).toBeVisible()
  await expect(names(page)).toHaveText(["Anna", "Jonas"])
  await expect(bar(page)).toHaveCount(0)
  await expect(page.locator(":focus")).toHaveText("Form messages")
  expect(
    await sql("select name from storefront_studio_form_submission order by name")
  ).toEqual([{ name: "Anna" }, { name: "Jonas" }])
})

test("several messages are not deleted without a permission, or when one is gone", async ({
  page,
  sql,
  addMessage,
}) => {
  const id = await addMessage("Anna")
  await addMessage("Ilze")
  await openAdmin(page, PATH)
  await selectPage(page).click()
  await bar(page).getByRole("button", { name: "Delete" }).click()
  const confirm = prompt(page).getByRole("button", { name: "Delete" })

  await page.route(`${MESSAGES}/batch`, (route) =>
    route.fulfill({
      status: 403,
      json: { type: "forbidden", message: "customer:delete" },
    })
  )
  await confirm.click()
  await expect(prompt(page).getByRole("alert")).toHaveText(
    /Your role in Medusa may not delete customers/
  )
  await page.unroute(`${MESSAGES}/batch`)

  await sql("delete from storefront_studio_form_submission where id = $1", [id])
  await confirm.click()
  await expect(prompt(page).getByRole("alert")).toContainText(
    "Some of them were already deleted"
  )
  await prompt(page).getByRole("button", { name: "Cancel" }).click()
  await expect(names(page)).toHaveText(["Ilze"])
  // What is gone is not selected any more.
  await expect(bar(page)).toContainText("1 selected")
  await bar(page).getByRole("button", { name: "Delete" }).click()
  await expect(prompt(page)).toContainText("Delete 1 message?")
  await confirm.click()
  await expect(page.getByText("No messages yet")).toBeVisible()
})

test.describe("on a phone", () => {
  test.use({ viewport: PHONE, hasTouch: true })

  test("a row has the name, the message and the time", async ({
    page,
    addMessage,
    addChannel,
  }) => {
    await addChannel("Web")
    const long = "A question that is much too long for one line of any phone"
    await addMessage("Ilze", { message: `${long}\n\n${long}` })
    await openAdmin(page, PATH)

    await expect(columns(page)).toHaveCount(0)
    await expect(
      page.getByRole("button", { name: "Storefront section: Form messages" })
    ).toBeVisible()
    await expect(cells(page, "Ilze")).toHaveCount(1)
    await expect(cells(page, "Ilze")).toHaveText(/^Ilze\s+A question.*\s+Today, /, {
      useInnerText: true,
    })
    const isInside = () =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth
      )
    const table = (await page.getByRole("table").boundingBox())!
    expect(table.x + table.width).toBeLessThanOrEqual(PHONE.width)
    expect(await isInside()).toBe(true)

    await selectRow(page, "Ilze").tap()
    await expect(bar(page)).toContainText("1 selected")
    expect(await isInside()).toBe(true)
    await selectRow(page, "Ilze").tap()
    await expect(bar(page)).toHaveCount(0)

    await link(page, "Ilze").tap()
    const ilze = drawer(page, "Ilze")
    for (const part of [
      ilze.getByRole("link", { name: "Reply by email" }),
      ilze.getByRole("button", { name: "Delete" }),
    ]) {
      expect(await tapHeight(part)).toBeGreaterThanOrEqual(44)
    }
    expect(await isInside()).toBe(true)
    await ilze.getByRole("button", { name: "Delete" }).tap()
    await prompt(page).getByRole("button", { name: "Delete" }).tap()
    await expect(page.getByText("No messages yet")).toBeVisible()
  })
})
