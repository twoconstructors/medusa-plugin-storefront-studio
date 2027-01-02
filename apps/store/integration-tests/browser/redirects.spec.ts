/** The list of old addresses, a redirect over it, and the import of a file. */
import type { Page } from "@playwright/test"
import { ENTRIES, prompt, tapHeight } from "./editor"
import { hero, setStorefronts } from "./preview"
import { bar, selectPage, selectRow } from "./selection"
import { expect, openAdmin, PHONE, test as base } from "./test"

const PATH = "/storefront/redirects"
const REDIRECTS = "/admin/content/redirects"

type Values = {
  url?: string
  reference?: string
  reference_id?: string
  sales_channel_id?: string
}

const test = base.extend<{
  /** Adds a redirect, and gives back its id. */
  add: (path: string, to: string | Values) => Promise<string>
  /** Creates a page that is live, unless it is a draft, and gives back its id. */
  makePage: (
    title: string,
    made?: { slug?: string; isDraft?: boolean }
  ) => Promise<string>
  addChannel: (name: string) => Promise<string>
  /** What is stored, such as `/a > /b`. */
  stored: () => Promise<string[]>
}>({
  add: async ({ post }, use) => {
    await use(async (path, to) => {
      const values = typeof to === "string" ? { url: to } : to
      return (await post(REDIRECTS, { path, ...values })).redirect.id
    })
  },
  makePage: async ({ post }, use) => {
    await use(async (title, { slug = "contact", isDraft = false } = {}) => {
      const { entry } = await post(ENTRIES, {
        type: "page",
        title,
        slug,
        blocks: [hero(title)],
      })
      if (!isDraft) {
        await post(`${ENTRIES}/${entry.id}/publish`, { revision: 1 })
      }
      return entry.id
    })
  },
  addChannel: async ({ post }, use) => {
    await use(
      async (name) =>
        (await post("/admin/sales-channels", { name })).sales_channel.id
    )
  },
  stored: async ({ get }, use) => {
    await use(async () => {
      const { redirects } = await get(`${REDIRECTS}?order=path&limit=100`)
      return redirects.map(
        ({ path, url, reference }: Record<string, string | null>) =>
          `${path} > ${url ?? reference}`
      )
    })
  },
})

const pageLink = (id: string) => ({ reference: "page", reference_id: id })

/** The old addresses in the list, each of which opens its redirect. */
const addresses = (page: Page) => page.locator("tbody .sfs-title > a")
const row = (page: Page, address: string) =>
  page
    .getByRole("row")
    .filter({ has: page.getByRole("link", { name: address, exact: true }) })
const shown = async (page: Page, address: string) =>
  (
    await row(page, address).locator("td:not(.sfs-select-column)").allInnerTexts()
  )
    .slice(0, -1)
    .map((text) => text.replace(/\s*\n\s*/g, " | "))
const drawer = (page: Page, name: string) =>
  page.getByRole("dialog", { name, exact: true })
const input = (page: Page, name: string) =>
  page.getByRole("dialog").getByRole("textbox", { name })
const select = (page: Page, name: string) =>
  page.getByRole("dialog").getByRole("combobox", { name })
const button = (page: Page, name: string) =>
  page.getByRole("dialog").getByRole("button", { name, exact: true })
/** What visitors open and what they see. */
const visitors = (page: Page) =>
  page.getByRole("table", { name: "What visitors get" }).getByRole("cell")

async function choose(page: Page, name: string, option: string) {
  await select(page, name).click()
  await page.getByRole("option", { name: option, exact: true }).click()
}

async function choosePage(page: Page, title: string) {
  await page.getByRole("dialog").getByRole("button", { name: /^Page: / }).click()
  const pages = page.getByRole("dialog", { name: "Page", exact: true })
  await pages.getByRole("button", { name: title, exact: true }).click()
  await expect(pages).toHaveCount(0)
}

const pickFile = (page: Page, content: string | Buffer, name = "old-shop.csv") =>
  page
    .getByRole("dialog")
    .locator("input[type=file]")
    .setInputFiles({ name, mimeType: "text/csv", buffer: Buffer.from(content) })

const numbers = (page: Page) => page.getByRole("dialog").getByRole("definition")
const leftOut = (page: Page) =>
  page.getByRole("dialog").getByRole("listitem")

test("without redirects, the list says what they are for", async ({ page }) => {
  await openAdmin(page, PATH)

  await expect(page).toHaveTitle("Redirects - Medusa")
  await expect(
    page.getByRole("heading", { name: "No redirects yet" })
  ).toBeVisible()
  await expect(page.getByRole("searchbox")).toHaveCount(0)
  await expect(page.getByRole("link", { name: "Create", exact: true })).toHaveCount(0)
  await expect(
    page
      .getByRole("navigation", { name: "Storefront" })
      .getByRole("link", { name: "Redirects" })
  ).toHaveAttribute("aria-current", "page")

  for (const [name, title] of [
    ["Import from a file", "Import redirects"],
    ["Create redirect", "Create redirect"],
  ]) {
    await page.getByRole("link", { name }).click()
    await expect(drawer(page, title!)).toBeVisible()
    await button(page, "Cancel").click()
    await expect(page).toHaveURL(`/app${PATH}`)
    await expect(page.getByRole("link", { name })).toBeFocused()
  }
})

test("the list says where each address leads, and whether it does", async ({
  page,
  add,
  makePage,
  addChannel,
}) => {
  const wholesale = await addChannel("Wholesale")
  const contact = await makePage("Contact us", { slug: "contact" })
  await makePage("FAQ", { slug: "faq" })
  const sale = await makePage("Winter sale", { slug: "sale-2026", isDraft: true })
  await add("/faq", pageLink(contact))
  await add("/gift-card", "https://giftcards.example/baltic-linen")
  await add("/kontakti.php?id=3", {
    ...pageLink(contact),
    sales_channel_id: wholesale,
  })
  await add("/sale", pageLink(sale))
  await openAdmin(page, PATH)

  await expect(page.getByRole("columnheader")).toHaveText([
    // Above the checkboxes.
    "",
    "Old address",
    "Leads to",
    "Channels",
    "Status",
    "Actions",
  ])
  await expect(addresses(page)).toHaveText([
    "/faq",
    "/gift-card",
    "/kontakti.php?id=3",
    "/sale",
  ])
  await expect(row(page, "/sale")).toContainText("Target is offline")
  expect(await shown(page, "/faq")).toEqual([
    "/faq",
    "Contact us | Page · /contact",
    "All channels",
    "Page is live here",
  ])
  expect(await shown(page, "/gift-card")).toEqual([
    "/gift-card",
    "giftcards.example/baltic-linen | Web address",
    "All channels",
    "Active",
  ])
  expect(await shown(page, "/kontakti.php?id=3")).toEqual([
    "/kontakti.php?id=3",
    "Contact us | Page · /contact",
    "Wholesale",
    "Active",
  ])
})

test("search, filters and sorting are in the address, also behind a redirect", async ({
  page,
  add,
  makePage,
}) => {
  const contact = await makePage("Contact us")
  await add("/a-shirt", "/shirts")
  await add("/b-shirt", "/shirts")
  await add("/shirt-contact", pageLink(contact))
  await openAdmin(page, PATH)
  await page.getByRole("searchbox").fill("shirt")
  await page.getByRole("button", { name: "Add filter" }).click()
  await page.getByRole("menuitem", { name: "Leads to" }).click()
  await page
    .getByRole("dialog", { name: "Leads to" })
    .getByRole("button", { name: "Web address" })
    .click()
  await page.keyboard.press("Escape")
  await page.getByRole("button", { name: "Sort" }).click()
  await page.getByRole("menuitemradio", { name: /^Descending/ }).click()
  await page.keyboard.press("Escape")
  await expect(addresses(page)).toHaveText(["/b-shirt", "/a-shirt"])

  const query = "?q=shirt&reference=address&order=-path"
  await expect(page).toHaveURL(`/app${PATH}${query}`)
  await page.getByRole("link", { name: "/b-shirt" }).click()
  await expect(drawer(page, "Edit redirect")).toBeVisible()
  await expect(page).toHaveURL(/\/redirects\/sfredirect_\w+\?q=shirt&/)
  await page.keyboard.press("Escape")
  await expect(page).toHaveURL(`/app${PATH}${query}`)
  await expect(page.getByRole("link", { name: "/b-shirt" })).toBeFocused()
})

test("a redirect is made from a whole old link", async ({
  page,
  makePage,
  addChannel,
  stored,
  get,
}) => {
  const wholesale = await addChannel("Wholesale")
  const contact = await makePage("Contact us", { slug: "contact" })
  await setStorefronts(page, {
    name: "Shop",
    url: "https://balticlinen.example",
    sales_channel_ids: null,
    preview_path: "/preview",
  })
  await openAdmin(page, `${PATH}/create`)
  const save = button(page, "Save")
  await expect(input(page, "Old address")).toBeFocused()
  await expect(save).toHaveAccessibleDescription("Type the old address.")
  await expect(visitors(page)).toHaveText(["-", "-"])

  await input(page, "Old address").fill(
    "https://old.example/shop/kontakti.php?id=3#map"
  )
  await expect(visitors(page)).toHaveText([
    "balticlinen.example/shop/kontakti.php?id=3",
    "-",
  ])
  await expect(save).toHaveAccessibleDescription("Choose a page.")
  await choosePage(page, "Contact us")
  await expect(input(page, "Old address")).toHaveValue("/shop/kontakti.php?id=3")
  await expect(visitors(page)).toHaveText([
    "balticlinen.example/shop/kontakti.php?id=3",
    "balticlinen.example/contact",
  ])
  await expect(page.getByRole("dialog")).toContainText(
    "If the page gets another address, the redirect follows it."
  )
  await choose(page, "Sales channel", "Wholesale")
  await save.click()

  await expect(page.getByText("The redirect was created")).toBeVisible()
  await expect(page).toHaveURL(`/app${PATH}`)
  await expect(addresses(page)).toHaveText(["/shop/kontakti.php?id=3"])
  expect(await stored()).toEqual(["/shop/kontakti.php?id=3 > page"])
  const { redirects } = await get(REDIRECTS)
  expect(redirects[0]).toMatchObject({
    reference_id: contact,
    url: null,
    sales_channel_id: wholesale,
  })
})

test("a page that is live at the address is said before it is saved", async ({
  page,
  add,
  makePage,
  stored,
}) => {
  const contact = await makePage("Contact us", { slug: "contact" })
  await makePage("FAQ", { slug: "faq" })
  const id = await add("/old-faq", pageLink(contact))
  await openAdmin(page, `${PATH}/${id}`)
  await expect(visitors(page).last()).toHaveText(/\/contact$/)

  await input(page, "Old address").fill("/faq")
  await expect(input(page, "Old address")).toHaveAccessibleDescription(
    "A page is live at this address. Visitors see the page “FAQ”, not this redirect. It starts to work when that page is unpublished or gets another address."
  )
  await expect(visitors(page).last()).toHaveText("The page “FAQ”, for now")
  await button(page, "Save").click()

  await expect(page.getByText("The redirect was saved")).toBeVisible()
  await expect(row(page, "/faq")).toContainText("Page is live here")
  await expect(page.getByRole("link", { name: "/faq" })).toBeFocused()
  expect(await stored()).toEqual(["/faq > page"])
})

test("a page that is live in one channel hides the redirect only there", async ({
  page,
  add,
  addChannel,
  post,
}) => {
  const wholesale = await addChannel("Wholesale")
  const { entry } = await post(ENTRIES, {
    type: "page",
    title: "FAQ",
    slug: "faq",
    blocks: [hero("FAQ")],
    sales_channel_ids: [wholesale],
  })
  await post(`${ENTRIES}/${entry.id}/publish`, { revision: 1 })
  await add("/faq", "/help")
  await openAdmin(page, PATH)
  await expect(row(page, "/faq")).toContainText("Page is live in some channels")

  await page.getByRole("link", { name: "/faq" }).click()
  await expect(input(page, "Old address")).toHaveAccessibleDescription(
    "A page is live at this address. Visitors of Wholesale see “FAQ”, not this redirect. Visitors of the other sales channels are sent on."
  )
  await expect(visitors(page).last()).toHaveText(/\/help$/)
  await choose(page, "Sales channel", "Wholesale")
  await expect(visitors(page).last()).toHaveText("The page “FAQ”, for now")
})

test("a redirect that is deleted meanwhile can be closed", async ({
  page,
  add,
  sql,
}) => {
  const id = await add("/a", "/b")
  await openAdmin(page, `${PATH}/${id}`)
  await input(page, "Web address").fill("/c")
  await sql("delete from storefront_studio_redirect")
  await button(page, "Save").click()
  await expect(page.getByRole("dialog")).toContainText(
    "This redirect doesn’t exist"
  )
  await page.keyboard.press("Escape")
  await expect(page).toHaveURL(`/app${PATH}`)
})

test("what leads nowhere yet is said too", async ({ page, makePage }) => {
  await makePage("Winter sale", { slug: "winter", isDraft: true })
  await makePage("", { slug: "", isDraft: true })
  await openAdmin(page, `${PATH}/create`)
  await input(page, "Old address").fill("/sale")
  // The list says it before one is chosen, and has a name for one without a title.
  await choosePage(page, "Winter sale Draft")
  const chosen = page.getByRole("dialog").getByRole("button", { name: /^Page: / })
  await expect(chosen).toHaveAccessibleName("Page: Winter sale")
  await expect(chosen).toHaveAccessibleDescription(
    "Hidden: the page is not published. You can save the redirect now. Until that changes, visitors who are sent here get a “not found” page."
  )
  await choosePage(page, "Untitled Draft")
  await expect(chosen).toHaveAccessibleName("Page: Untitled")
  await expect(visitors(page).last()).toHaveText("A “not found” page, for now")
  await button(page, "Save").click()
  await expect(row(page, "/sale")).toContainText("Untitled")
  await expect(row(page, "/sale")).toContainText("Target is offline")
})

test("a page of another channel is said to be hidden from this one", async ({
  page,
  addChannel,
  post,
}) => {
  const [retail] = [await addChannel("Retail"), await addChannel("Wholesale")]
  const { entry } = await post(ENTRIES, {
    type: "page",
    title: "FAQ",
    slug: "faq",
    blocks: [hero("FAQ")],
    sales_channel_ids: [retail],
  })
  await post(`${ENTRIES}/${entry.id}/publish`, { revision: 1 })
  await openAdmin(page, `${PATH}/create`)
  await choosePage(page, "FAQ")
  const warning = page.getByText("Hidden: not in this sales channel.")
  await expect(visitors(page).last()).toHaveText(/\/faq$/)
  await expect(warning).toHaveCount(0)
  await choose(page, "Sales channel", "Wholesale")
  await expect(warning).toBeVisible()
})

test("a refusal is beside its field, until it is changed", async ({
  page,
  add,
  stored,
}) => {
  await add("/a", "/b")
  await openAdmin(page, `${PATH}/create`)
  await choose(page, "Leads to", "Web address")
  const address = input(page, "Old address")
  const target = input(page, "Web address")
  const save = button(page, "Save")

  await address.fill("old page")
  await target.fill("mailto:shop@example.com")
  await save.click()
  await expect(target).toHaveAccessibleDescription(
    "Start the address with https://, http:// or a single /."
  )
  await target.fill("/c")
  await expect(target).toHaveAccessibleDescription("")
  await save.click()
  await expect(address).toHaveAccessibleDescription(
    "Start the address with a single /, and leave out what follows a #."
  )
  await address.fill("/a")
  await save.click()
  await expect(address).toHaveAccessibleDescription(
    "There is a redirect from this address already."
  )
  await address.fill("/b")
  await target.fill("/a")
  await save.click()
  await expect(target).toHaveAccessibleDescription(
    "This would send visitors in a circle, because that address leads back here."
  )
  await address.fill("/")
  await save.click()
  await expect(address).toHaveAccessibleDescription(
    "This is the address of your homepage, which visitors always see."
  )
  expect(await stored()).toEqual(["/a > /b"])
})

test("a save that fails says so, and one whose answer is lost is done", async ({
  page,
  stored,
}) => {
  await openAdmin(page, `${PATH}/create`)
  // Stored in another form than it is typed.
  await input(page, "Old address").fill("/%C3%BCber/?b=1&a=2")
  await choose(page, "Leads to", "Web address")
  await input(page, "Web address").fill("/b")
  const loseChanges = (isReceived: boolean) =>
    page.route(`**${REDIRECTS}`, async (route) => {
      if (route.request().method() !== "POST") {
        return route.fallback()
      }
      if (isReceived) {
        await route.fetch()
      }
      await route.abort("connectionreset")
    })

  await loseChanges(false)
  await button(page, "Save").click()
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "Check your connection"
  )
  expect(await stored()).toEqual([])
  await page.unroute(`**${REDIRECTS}`)

  await loseChanges(true)
  await input(page, "Web address").press("Enter")
  await expect(page.getByText("The redirect was created")).toBeVisible()
  expect(await stored()).toEqual(["/über?a=2&b=1 > /b"])
})

test("a redirect is deleted from the list and from its drawer", async ({
  page,
  add,
  stored,
}) => {
  await add("/a", "/x")
  await add("/b", "/x")
  await add("/c", "/x")
  await openAdmin(page, PATH)

  const menu = page.getByRole("button", { name: "Actions for /a" })
  await menu.click()
  await page.getByRole("menuitem", { name: "Delete" }).click()
  await expect(prompt(page)).toContainText(
    "Visitors who open /a are no longer sent on."
  )
  await prompt(page).getByRole("button", { name: "Cancel" }).click()
  await expect(menu).toBeFocused()
  await menu.click()
  await page.getByRole("menuitem", { name: "Delete" }).click()
  await prompt(page).getByRole("button", { name: "Delete" }).click()
  await expect(addresses(page)).toHaveText(["/b", "/c"])

  await page.getByRole("link", { name: "/b" }).click()
  await button(page, "Delete redirect").click()
  await prompt(page).getByRole("button", { name: "Delete" }).click()
  await expect(page).toHaveURL(`/app${PATH}`)
  await expect(addresses(page)).toHaveText(["/c"])
  await expect(page.locator(":focus")).toHaveText("Redirects")
  expect(await stored()).toEqual(["/c > /x"])
})

test("a redirect that is gone leads back to the list", async ({ page }) => {
  await openAdmin(page, `${PATH}/sfredirect_gone`)

  await expect(page.getByRole("dialog")).toContainText(
    "This redirect doesn’t exist"
  )
  await page.getByRole("button", { name: "Show all redirects" }).click()
  await expect(page).toHaveURL(`/app${PATH}`)
})

test("a file says what it would do, and does it then", async ({
  page,
  add,
  stored,
}) => {
  await add("/changed", "/x")
  await add("/kept", "/y")
  await openAdmin(page, `${PATH}/import`)
  const start = button(page, "Import")
  await expect(start).toHaveAccessibleDescription("Choose a file first.")

  await pickFile(
    page,
    [
      "Old address;Leads to;Sales channel",
      "https://old.example/towel.html?id=12;/products/towel;",
      "/changed;/new;",
      "/kept;/y;",
      "/shop;/shop;",
      "/faq.html;;",
      "/one;/two;",
      "/two;/one;",
    ].join("\r\n")
  )
  await expect(page.getByRole("dialog")).toContainText("old-shop.csv7 lines")
  await expect(numbers(page)).toHaveText(["2", "1", "3"])
  await expect(page.getByRole("dialog")).toContainText(
    "1 redirect of this file is there already, and stays as it is."
  )
  await expect(leftOut(page)).toHaveText([
    "Line 5/shopIt leads to itself",
    "Line 6/faq.htmlThere is no address to lead to",
    "Line 8/twoWith line 7, it would send visitors in a circle",
  ])
  expect(await stored()).toEqual(["/changed > /x", "/kept > /y"])

  await start.click()
  await expect(page.getByText("2 added, 1 changed").first()).toBeVisible()
  await expect(page).toHaveURL(`/app${PATH}`)
  await expect(addresses(page)).toHaveText([
    "/changed",
    "/kept",
    "/one",
    "/towel.html?id=12",
  ])
  await expect(page.getByRole("link", { name: "Import", exact: true })).toBeFocused()
  expect(await stored()).toEqual([
    "/changed > /new",
    "/kept > /y",
    "/one > /two",
    "/towel.html?id=12 > /products/towel",
  ])
})

test("a file that cannot be read says why, and another one can be chosen", async ({
  page,
}) => {
  await openAdmin(page, `${PATH}/import`)
  const alert = page.getByRole("dialog").getByRole("alert")
  await pickFile(page, Buffer.from("/\xfe,/b", "latin1"))
  await expect(alert).toContainText("This is not a CSV file in UTF-8")
  await pickFile(page, "Old,New")
  await expect(alert).toContainText("This file has no redirects.")

  await pickFile(page, "/a,/b")
  await expect(numbers(page)).toHaveText(["1", "0", "0"])
  await expect(alert).toHaveCount(0)
  // One that was corrected can be dropped in its place.
  const files = await page.evaluateHandle(() => {
    const transfer = new DataTransfer()
    transfer.items.add(new File(["/a,/b\n/c,/d"], "old-shop.csv"))
    return transfer
  })
  await page
    .getByText("old-shop.csv")
    .dispatchEvent("drop", { dataTransfer: files })
  await expect(numbers(page)).toHaveText(["2", "0", "0"])
  await button(page, "Remove old-shop.csv").click()
  await expect(
    page.getByRole("dialog").getByRole("button", { name: /^Choose a file/ })
  ).toBeFocused()
  await expect(button(page, "Import")).toHaveAccessibleDescription(
    "Choose a file first."
  )
})

test("the template can be imported", async ({ page }) => {
  await openAdmin(page, `${PATH}/import`)
  const waiting = page.waitForEvent("download")
  await page.getByRole("link", { name: "Download redirects-template.csv" }).click()
  const file = await waiting
  expect(file.suggestedFilename()).toBe("redirects-template.csv")
  await page.locator("input[type=file]").setInputFiles(await file.path())
  await expect(numbers(page)).toHaveText(["2", "0", "0"])
})

test("an import whose answer is lost is done, and one that failed can go on", async ({
  page,
  stored,
}) => {
  await openAdmin(page, `${PATH}/import`)
  await pickFile(page, "/a,/b")
  await expect(numbers(page)).toHaveText(["1", "0", "0"])
  const confirm = `**${REDIRECTS}/imports/*/confirm`

  await page.route(confirm, (route) => route.abort("connectionreset"))
  await button(page, "Import").click()
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "The import did not finish."
  )
  await expect(numbers(page)).toHaveText(["1", "0", "0"])
  expect(await stored()).toEqual([])
  await page.unroute(confirm)

  // As after an hour, or when the server was started again.
  await page.route(confirm, (route) =>
    route.fulfill({ status: 404, json: { type: "not_found", message: "Gone" } })
  )
  await button(page, "Import").click()
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "this was open for too long"
  )
  await page.unroute(confirm)

  await page.route(confirm, async (route) => {
    await route.fetch()
    await route.abort("connectionreset")
  })
  await button(page, "Import").click()
  await expect(page.getByText("1 added, 0 changed").first()).toBeVisible()
  expect(await stored()).toEqual(["/a > /b"])
})

test("an import is done also when nothing was heard of it for a while", async ({
  page,
  stored,
}) => {
  await openAdmin(page, `${PATH}/import`)
  await pickFile(page, "/a,/b")
  await expect(numbers(page)).toHaveText(["1", "0", "0"])
  const imports = `**${REDIRECTS}/imports**`
  await page.route(imports, (route) => route.abort("connectionreset"))
  const confirm = `**${REDIRECTS}/imports/*/confirm`
  await page.route(confirm, async (route) => {
    await route.fetch()
    await route.abort("connectionreset")
  })
  await button(page, "Import").click()
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "Check your connection"
  )
  expect(await stored()).toEqual(["/a > /b"])
  await page.unroute(confirm)
  await page.unroute(imports)

  await button(page, "Import").click()
  await expect(page.getByText("1 added, 0 changed").first()).toBeVisible()
  await expect(page).toHaveURL(`/app${PATH}`)
})

/** Adds redirects from /old/001 on. */
const addMany = (
  sql: (text: string, values?: unknown[]) => Promise<unknown>,
  count: number
) =>
  sql(
    `insert into storefront_studio_redirect (id, path, query, url)
     select 'sfredirect_' || n, '/old/' || lpad(n::text, greatest(3, length(n::text)), '0'), '', '/x'
     from generate_series(1, $1::int) n`,
    [count]
  )

test("a page of redirects is selected, and another list drops it", async ({
  page,
  sql,
  add,
  stored,
}) => {
  await addMany(sql, 21)
  await add("/mine", "/y")
  await openAdmin(page, PATH)

  await selectPage(page).click()
  await expect(bar(page)).toContainText("20 selected")
  await selectRow(page, "/old/001").click()
  await expect(bar(page)).toContainText("19 selected")

  const isDropped = async () => {
    await expect(bar(page)).toHaveCount(0)
    await expect(selectPage(page)).not.toBeChecked()
  }
  await page.getByRole("button", { name: "Next" }).click()
  await expect(addresses(page)).toHaveText(["/old/020", "/old/021"])
  await isDropped()
  await selectPage(page).click()
  await page.getByRole("searchbox", { name: "Search" }).fill("/old")
  await expect(addresses(page)).toHaveCount(20)
  await isDropped()

  // Nor is it back on the way back, or there in another order or with a filter.
  await selectPage(page).click()
  await page.getByRole("button", { name: "Next" }).click()
  await expect(addresses(page)).toHaveCount(1)
  await page.goBack()
  await expect(addresses(page)).toHaveCount(20)
  await isDropped()
  await selectRow(page, "/old/001").click()
  await page.getByRole("button", { name: "Sort" }).click()
  // A key in a menu is for the menu.
  await page.keyboard.press("d")
  await expect(prompt(page)).toHaveCount(0)
  await page.getByRole("menuitemradio", { name: /^Descending/ }).click()
  await page.keyboard.press("Escape")
  await expect(addresses(page).first()).toHaveText("/old/021")
  await isDropped()
  await selectRow(page, "/old/021").click()
  await page.getByRole("button", { name: "Add filter" }).click()
  await page.getByRole("menuitem", { name: "Leads to" }).click()
  await page
    .getByRole("dialog", { name: "Leads to" })
    .getByRole("button", { name: "Web address", exact: true })
    .click()
  await page.keyboard.press("Escape")
  await expect(page).toHaveURL(/reference=address/)
  await isDropped()

  // The last page goes with its rows.
  await page.getByRole("button", { name: "Next" }).click()
  await expect(addresses(page)).toHaveText(["/old/001"])
  await selectPage(page).click()
  await bar(page).getByRole("button", { name: "Delete" }).click()
  await expect(prompt(page)).toContainText("Delete 1 redirect?")
  await prompt(page).getByRole("button", { name: "Delete" }).click()
  await expect(page.getByText("1 redirect was deleted")).toBeVisible()
  await expect(addresses(page)).toHaveCount(20)
  expect(await stored()).toHaveLength(21)
})

test("all that a search finds is deleted, also when the answer is lost", async ({
  page,
  sql,
  add,
  stored,
}) => {
  await addMany(sql, 45)
  await add("/mine", "/y")
  await openAdmin(page, `${PATH}?q=/old`)
  await expect(addresses(page)).toHaveCount(20)
  await selectRow(page, "/old/003").click()

  const all = bar(page).getByRole("button", { name: "Select all 45" })
  await page.route(/fields=id/, (route) => route.abort("connectionreset"))
  await all.click()
  await expect(page.getByText("They could not be selected")).toBeVisible()
  await expect(bar(page)).toContainText("1 selected")
  await page.unroute(/fields=id/)
  await all.click()
  await expect(bar(page)).toContainText("45 selected")
  await expect(all).toHaveCount(0)
  await expect(selectPage(page)).toBeChecked()
  await selectRow(page, "/old/003").click()
  await expect(bar(page)).toContainText("44 selected")

  await bar(page).getByRole("button", { name: "Delete" }).click()
  await expect(prompt(page)).toContainText("Delete 44 redirects?")
  const confirm = prompt(page).getByRole("button", { name: "Delete" })
  // It does not arrive.
  const batch = `**${REDIRECTS}/batch`
  await page.route(batch, (route) => route.abort("connectionreset"))
  await confirm.click()
  await expect(prompt(page).getByRole("alert")).toContainText(
    "Check your connection"
  )
  expect(await stored()).toHaveLength(46)
  await page.unroute(batch)
  // It does, and only its answer is lost.
  await page.route(batch, async (route) => {
    await route.fetch()
    await route.abort("connectionreset")
  })
  await confirm.click()
  await expect(page.getByText("44 redirects were deleted")).toBeVisible()
  await expect(addresses(page)).toHaveText(["/old/003"])
  expect(await stored()).toEqual(["/mine > /y", "/old/003 > /x"])
})

test("all of one search are never selected for another", async ({
  page,
  sql,
  add,
}) => {
  await addMany(sql, 25)
  await add("/mine", "/y")
  await openAdmin(page, PATH)
  await selectRow(page, "/mine").click()

  let answer = () => {}
  const isAnswered = new Promise<void>((resolve) => (answer = resolve))
  await page.route(/fields=id/, async (route) => {
    await isAnswered
    await route.continue()
  })
  const done = page.waitForResponse(/fields=id/)
  await bar(page).getByRole("button", { name: "Select all 26" }).click()
  await page.getByRole("searchbox", { name: "Search" }).fill("/mine")
  await expect(addresses(page)).toHaveText(["/mine"])
  answer()
  await (await done).finished()
  // Once the answer has been used, all can be asked for again.
  await selectRow(page, "/mine").click()
  await expect(bar(page).getByRole("button", { name: "Delete" })).toBeEnabled()
  await expect(bar(page)).toContainText("1 selected")
})

test("when one of all is gone, all can be selected again", async ({
  page,
  sql,
  stored,
}) => {
  await addMany(sql, 25)
  await openAdmin(page, PATH)
  await selectRow(page, "/old/001").click()
  await bar(page).getByRole("button", { name: "Select all 25" }).press("Enter")
  await expect(bar(page)).toContainText("25 selected")
  const remove = bar(page).getByRole("button", { name: "Delete" })
  await expect(remove).toBeFocused()

  await sql("delete from storefront_studio_redirect where path = '/old/025'")
  await remove.click()
  await prompt(page).getByRole("button", { name: "Delete" }).click()
  await expect(prompt(page).getByRole("alert")).toContainText(
    "Some of them were already deleted"
  )
  expect(await stored()).toHaveLength(24)
  await prompt(page).getByRole("button", { name: "Cancel" }).click()
  await expect(bar(page)).toHaveCount(0)
  await selectRow(page, "/old/001").click()
  await bar(page).getByRole("button", { name: "Select all 24" }).click()
  await expect(bar(page)).toContainText("24 selected")
  await remove.click()
  await prompt(page).getByRole("button", { name: "Delete" }).click()
  await expect(page.getByText("No redirects yet")).toBeVisible()
})

test("no more are selected than one request can delete", async ({
  page,
  sql,
}) => {
  await addMany(sql, 10_001)
  await openAdmin(page, PATH)
  await selectRow(page, "/old/001").click()
  await page.keyboard.press("a")
  await expect(bar(page)).toContainText("10,000 selected")
  await bar(page).getByRole("button", { name: "Delete" }).click()
  await expect(prompt(page)).toContainText("Delete 10,000 redirects?")
  await prompt(page).getByRole("button", { name: "Delete" }).click()
  await expect(page.getByText("10,000 redirects were deleted")).toBeVisible({
    timeout: 60_000,
  })
  await expect(addresses(page)).toHaveCount(1)
})

test.describe("on a phone", () => {
  test.use({ viewport: PHONE, hasTouch: true })

  test("a row has the address, where it leads and its status", async ({
    page,
    add,
    makePage,
  }) => {
    const contact = await makePage("Contact us")
    const long = `/shop/${"a-very-long-address-".repeat(8)}.html`
    await add("/faq.html", pageLink(contact))
    await add(long, "/x")
    await openAdmin(page, PATH)

    await expect(page.getByRole("columnheader")).toHaveCount(0)
    await expect(row(page, "/faq.html").getByRole("cell").nth(1)).toHaveText(
      /^\/faq\.html\s+Contact us · Page\s+Active$/,
      { useInnerText: true }
    )
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth
      )
    ).toBe(true)
    for (const name of ["Import", "Create"]) {
      expect(
        await tapHeight(page.getByRole("link", { name, exact: true }))
      ).toBeGreaterThanOrEqual(44)
    }
    const box = selectRow(page, "/faq.html")
    // The cell around it can be tapped too, and opens nothing.
    const cell = (await box.locator("..").boundingBox())!
    expect(Math.min(cell.width, cell.height)).toBeGreaterThanOrEqual(44)
    await page.touchscreen.tap(cell.x + 6, cell.y + cell.height - 6)
    await expect(box).toBeChecked()
    await bar(page).getByRole("button", { name: "Select all 2" }).tap()
    await expect(bar(page)).toContainText("2 selected")
    const edges = (await bar(page).boundingBox())!
    expect(edges.x).toBeGreaterThanOrEqual(0)
    expect(edges.x + edges.width).toBeLessThanOrEqual(PHONE.width)
    await box.tap()
    await selectRow(page, long).tap()
    await expect(bar(page)).toHaveCount(0)

    await page.getByRole("link", { name: "Create", exact: true }).tap()
    await expect(drawer(page, "Create redirect")).toBeVisible()
  })
})
