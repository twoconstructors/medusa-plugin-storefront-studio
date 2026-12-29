/** The list of product descriptions: Medusa's products, with how far each is. */
import type { Page } from "@playwright/test"
import { ENTRIES, tapHeight } from "./editor"
import { paragraph, setStorefronts, type Storefront } from "./preview"
import { test as base } from "./products"
import { expect, openAdmin, PHONE, setLocales } from "./test"

const PATH = "/storefront/products"
const LIST = "**/admin/content/products?*"
const DE = "de-DE"
const FR = "fr-FR"
const PHOTO = "https://images.example.com/shirt.png"

type Status = "none" | "draft" | "published" | "changed"

const rich = (text: string) =>
  JSON.stringify({ type: "doc", content: [paragraph(text)] })
const translated = (text: string) => ({
  fields: { description: { value: rich(text) } },
})

const test = base.extend<{
  /** The products that a new store of Medusa has are away during a test. */
  noProducts: void
  /** A product in the store's only channel, whose description has this status. */
  addProduct: (
    title: string,
    status?: Status,
    more?: { product?: object; translations?: object }
  ) => Promise<string>
  /** Chooses the store's languages, which the test's end takes out again. */
  setLanguages: (...codes: string[]) => Promise<void>
}>({
  noProducts: [
    async ({ sql }, use) => {
      const away = await sql(
        "update product set deleted_at = now() where deleted_at is null returning id"
      )
      await use()
      // The tests of other files use them.
      await sql("update product set deleted_at = null where id = any($1)", [
        away.map(({ id }) => id),
      ])
    },
    { auto: true },
  ],
  addProduct: async ({ get, post, makeProducts }, use) => {
    await use(async (title, status = "none", { product, translations } = {}) => {
      const { sales_channels } = await get("/admin/sales-channels")
      const [product_id] = await makeProducts({
        title,
        handle: title.toLowerCase().replaceAll(" ", "-"),
        description: `Medusa's text of ${title}`,
        sales_channels: [{ id: sales_channels[0].id }],
        ...product,
      })
      if (status === "none") {
        return product_id
      }
      const { entry } = await post(ENTRIES, { type: "product", product_id })
      const path = `${ENTRIES}/${entry.id}`
      const save = (revision: number, text: string) =>
        post(path, {
          revision,
          fields: { description: rich(text) },
          translations,
        })
      await save(1, `Rich text of ${title}`)
      if (status !== "draft") {
        await post(`${path}/publish`, { revision: 2 })
      }
      if (status === "changed") {
        await save(2, `New text of ${title}`)
      }
      return product_id
    })
  },
  setLanguages: async ({ get, post }, use) => {
    await use((...codes) => setLocales(get, post, ...codes))
    await setLocales(get, post)
  },
})

const rows = (page: Page) => page.locator("tbody").getByRole("row")
const names = (page: Page) => page.locator("tbody .sfs-product-title")
const columns = (page: Page) => page.getByRole("columnheader")
const actions = (page: Page, title: string) =>
  page.getByRole("button", { name: `Actions for ${title}`, exact: true })
const row = (page: Page, title: string) =>
  rows(page).filter({ has: actions(page, title) })
const cells = (page: Page, title: string) => row(page, title).getByRole("cell")
const item = (page: Page, name: string) => page.getByRole("menuitem", { name })
const openLive = (page: Page) => item(page, "Open on storefront")
const chip = (page: Page) =>
  page.getByRole("group", { name: "Rich description", exact: true })
const search = (page: Page) => page.getByRole("searchbox", { name: "Search" })
const query = (page: Page) =>
  Object.fromEntries(new URL(page.url()).searchParams)

async function choose(page: Page, title: string, action: string) {
  await actions(page, title).click()
  await item(page, action).click()
}

/** Turns on options of the only filter, and closes it. */
async function filterBy(page: Page, ...options: string[]) {
  await page.getByRole("button", { name: "Add filter" }).click()
  await item(page, "Rich description").click()
  const filter = page.getByRole("dialog", { name: "Rich description" })
  for (const option of options) {
    await filter.getByRole("button", { name: option, exact: true }).click()
  }
  await page.keyboard.press("Escape")
  await expect(filter).toBeHidden()
}

test("each product has Medusa's text and the status of its description", async ({
  page,
  addProduct,
}) => {
  await page.route(PHOTO, (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>',
    })
  )
  await addProduct("Shirt", "published", { product: { thumbnail: PHOTO } })
  await addProduct("Towel", "changed")
  await addProduct("Tablecloth", "draft")
  await addProduct("Cushion")
  await addProduct("Runner", "none", { product: { description: undefined } })
  await openAdmin(page, PATH)

  await expect(page).toHaveTitle("Product descriptions - Medusa")
  await expect(
    page.getByText(
      "Products without one show Medusa’s plain description on your storefront."
    )
  ).toBeVisible()
  // A store with one language has nothing to translate.
  await expect(columns(page)).toHaveText([
    "Product",
    "Plain description in Medusa",
    "Rich description",
    "Edited",
    "Actions",
  ])
  // The last created first.
  const today = /^Today, \d\d:\d\d$/
  for (const [index, expected] of [
    ["Runner", "Empty", "None yet", "–", ""],
    ["Cushion", "Medusa's text of Cushion", "None yet", "–", ""],
    ["Tablecloth", "Medusa's text of Tablecloth", "Draft", today, ""],
    ["Towel", "Medusa's text of Towel", "Unpublished changes", today, ""],
    ["Shirt", "Medusa's text of Shirt", "Published", today, ""],
  ].entries()) {
    await expect(rows(page).nth(index).getByRole("cell")).toHaveText(expected, {
      useInnerText: true,
    })
  }
  await expect(rows(page)).toHaveCount(5)
  await expect(row(page, "Shirt").locator("img")).toHaveJSProperty(
    "naturalWidth",
    9
  )
  await expect(row(page, "Towel").locator("img")).toHaveCount(0)
})

test("the translations of a description are summed up as those of a page", async ({
  page,
  addProduct,
  setLanguages,
}) => {
  await setLanguages(DE, FR)
  await addProduct("Shirt", "published", {
    translations: { [DE]: translated("Hemd"), [FR]: translated("Chemise") },
  })
  await addProduct("Towel", "draft", {
    translations: { [DE]: translated("Tuch") },
  })
  await addProduct("Tablecloth", "draft", {
    product: { description: "Hemmed by hand" },
  })
  await addProduct("Cushion")
  await openAdmin(page, PATH)

  await expect(columns(page).nth(3)).toHaveText("Translations")
  for (const [title, text] of [
    ["Shirt", "All ready"],
    ["Towel", "1 of 2 ready"],
    ["Tablecloth", "Not started"],
    ["Cushion", "–"],
  ]) {
    await expect(cells(page, title).nth(3)).toHaveText(text, {
      useInnerText: true,
    })
  }
  const mark = row(page, "Towel").getByRole("button", { name: "1 of 2 ready" })
  // As drawn, only work that was begun stands out.
  const orange = page.locator("tbody [class*='ui-tag-orange']")
  await expect(orange.filter({ visible: true })).toHaveText(["1 of 2 ready"])
  await expect(mark).toHaveAccessibleDescription("French (France): not started")
  await mark.hover()
  await expect(page.getByRole("tooltip")).toHaveText(
    "French (France) not started"
  )

  // The column is there too when no product of the page has a description.
  await page.goto(`/app${PATH}?status=none`)
  await expect(names(page)).toHaveText(["Cushion"])
  await expect(columns(page).nth(3)).toHaveText("Translations")
})

test("the filter finds each status, also after a reload and on the way back", async ({
  page,
  addProduct,
}) => {
  await addProduct("Shirt", "published")
  await addProduct("Towel", "changed")
  await addProduct("Tablecloth", "draft")
  await addProduct("Cushion")
  await openAdmin(page, PATH)
  await expect(names(page)).toHaveCount(4)

  for (const [option, status, title] of [
    ["None yet", "none", "Cushion"],
    ["Draft", "draft", "Tablecloth"],
    ["Published", "published", "Shirt"],
    ["Unpublished changes", "changed", "Towel"],
  ]) {
    await filterBy(page, option)
    await expect(names(page)).toHaveText([title])
    await expect(chip(page)).toHaveText(`Rich descriptionis${option}`)
    expect(query(page)).toEqual({ status })
    await page
      .getByRole("button", { name: "Remove filter Rich description" })
      .click()
    await expect(names(page)).toHaveCount(4)
  }

  await filterBy(page, "None yet", "Draft")
  const isKept = async () => {
    await expect(names(page)).toHaveText(["Cushion", "Tablecloth"])
    await expect(chip(page)).toHaveText("Rich descriptionisNone yet, Draft")
    expect(query(page)).toEqual({ status: "none,draft" })
  }
  await isKept()
  await page.reload()
  await isKept()
  await page
    .getByRole("navigation", { name: "Storefront" })
    .getByRole("link", { name: "Pages" })
    .click()
  await expect(page).toHaveURL(/\/storefront\/pages$/)
  await page.goBack()
  await isKept()

  await search(page).fill("shirt")
  await expect(page.getByText("No results")).toBeVisible()
  await page.getByRole("button", { name: "Clear all" }).click()
  await expect(names(page)).toHaveText(["Shirt"])
})

test("the search, the sorting and the page are in the address", async ({
  page,
  addProduct,
  makeProducts,
}) => {
  await addProduct("Zebra towel")
  await makeProducts(
    ...Array.from({ length: 21 }, (_, n) => `Napkin ${String(n + 1).padStart(2, "0")}`)
  )
  await openAdmin(page, PATH)
  await expect(names(page)).toHaveCount(20)

  await page.getByRole("button", { name: "Sort" }).click()
  await expect(page.getByRole("menuitemradio")).toHaveText([
    "Product",
    "Created",
    /^Ascending/,
    /^Descending/,
  ])
  await page.getByRole("menuitemradio", { name: "Product" }).click()
  await expect(names(page).first()).toHaveText("Zebra towel")
  await page.getByRole("menuitemradio", { name: "Ascending" }).click()
  await page.keyboard.press("Escape")
  await expect(names(page).first()).toHaveText("Napkin 01")

  await page.getByRole("button", { name: "Next" }).click()
  await expect(names(page)).toHaveText(["Napkin 21", "Zebra towel"])
  expect(query(page)).toEqual({ order: "title", offset: "20" })
  await page.reload()
  await expect(names(page)).toHaveText(["Napkin 21", "Zebra towel"])

  await search(page).fill("zebra")
  await expect(names(page)).toHaveText(["Zebra towel"])
  expect(query(page)).toEqual({ order: "title", q: "zebra" })
})

test("a store without products says so", async ({ page, addProduct }) => {
  await openAdmin(page, PATH)

  await expect(
    page.getByRole("heading", { name: "No products yet" })
  ).toBeVisible()
  await expect(page.getByRole("table")).toHaveCount(0)
  await expect(search(page)).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Add filter" })).toHaveCount(0)

  // Medusa's own screens add one without telling this list.
  await addProduct("Shirt")
  await page.getByRole("link", { name: "Orders" }).click()
  await expect(page).toHaveURL(/\/app\/orders$/)
  // The address changes first. Until its page is there, the list was never left.
  await expect(page.getByRole("heading", { name: "Orders" })).toBeVisible()
  await page.goBack()
  await expect(names(page)).toHaveText(["Shirt"])
})

test("a name and the menu open the editor, and a draft begins only when asked", async ({
  page,
  get,
  addProduct,
}) => {
  await addProduct("Shirt", "published")
  await addProduct("Towel")
  await openAdmin(page, `${PATH}?order=title`)
  const editor = page.getByRole("dialog")
  const close = async () => {
    await page.keyboard.press("Escape")
    await expect(editor).toHaveCount(0)
    expect(query(page)).toEqual({ order: "title" })
  }

  const link = page.getByRole("link", { name: "Shirt", exact: true })
  await link.click()
  await expect(editor).toHaveAccessibleName("Shirt")
  expect(query(page)).toEqual({ order: "title" })
  await close()
  await expect(link).toBeFocused()
  await choose(page, "Shirt", "Edit")
  await expect(editor).toHaveAccessibleName("Shirt")
  await close()
  await expect(actions(page, "Shirt")).toBeFocused()

  await expect(page.getByRole("link", { name: "Towel" })).toHaveCount(0)
  await page.route(`**${ENTRIES}`, (route) => route.abort())
  await choose(page, "Towel", "Write description")
  const message = page.locator("[data-sonner-toast]", {
    hasText: "The description of Towel could not be started",
  })
  await expect(message).toContainText("Check your connection and try again.")
  await expect(actions(page, "Towel")).toBeFocused()
  await expect(page).toHaveURL(/\/products\?order=title$/)
  expect((await get(ENTRIES)).count).toBe(1)

  await page.unroute(`**${ENTRIES}`)
  await choose(page, "Towel", "Write description")
  await expect(editor).toHaveAccessibleName("Towel")
  await close()
  await expect(actions(page, "Towel")).toBeFocused()
  await expect(cells(page, "Towel").nth(2)).toHaveText("Draft")
})

test("a draft that begins late does not take the place of another editor", async ({
  page,
  addProduct,
}) => {
  await addProduct("Shirt", "published")
  await addProduct("Towel")
  await addProduct("Apron")
  await openAdmin(page, `${PATH}?order=title`)
  const editor = page.getByRole("dialog")
  let answer = () => {}
  let held = Promise.resolve()
  await page.route(`**${ENTRIES}`, async (route) => {
    const response = await route.fetch()
    await held
    await route.fulfill({ response })
  })
  const begin = async (title: string) => {
    held = new Promise((resolve) => (answer = resolve))
    const sent = page.waitForRequest(`**${ENTRIES}`)
    await choose(page, title, "Write description")
    await sent
  }

  await begin("Towel")
  await page.getByRole("link", { name: "Shirt", exact: true }).click()
  await expect(editor).toHaveAccessibleName("Shirt")
  const address = page.url()
  answer()
  // Below the editor, where it has no role. The answer has arrived then.
  await expect(
    page.locator("tbody tr").filter({ hasText: "Towel" })
  ).toContainText("Draft")
  await expect(editor).toHaveAccessibleName("Shirt")
  expect(page.url()).toBe(address)
  await page.keyboard.press("Escape")
  await expect(editor).toHaveCount(0)
  await expect(cells(page, "Towel").nth(2)).toHaveText("Draft")

  // With the list still open, a late answer opens it, over the list as it is now.
  await begin("Apron")
  const searched = { order: "title", q: "apron" }
  await search(page).fill("apron")
  await expect.poll(() => query(page)).toEqual(searched)
  await expect(names(page)).toHaveText(["Apron"])
  answer()
  await expect(editor).toHaveAccessibleName("Apron")
  expect(query(page)).toEqual(searched)
})

test("the menu leads to the product on the storefront", async ({
  page,
  context,
  addProduct,
}) => {
  await addProduct("Shirt", "published")
  await addProduct("Towel")
  await openAdmin(page, PATH)

  // Also without a rich description, because the product is there.
  for (const [title, text] of [
    ["Towel", "Medusa's text of Towel"],
    ["Shirt", "Rich text of Shirt"],
  ]) {
    await actions(page, title).click()
    const opened = context.waitForEvent("page")
    await openLive(page).click()
    const site = await opened
    await expect(site).toHaveURL(
      `${process.env.BROWSER_TEST_STOREFRONT_URL}/products/${title.toLowerCase()}`
    )
    await expect(site.getByText(text)).toBeVisible()
    await site.close()
  }
})

test("the menu follows the option, and says why a product cannot be opened", async ({
  page,
  post,
  get,
  addProduct,
}) => {
  const outlet = (
    await post("/admin/sales-channels", { name: "Outlet" })
  ).sales_channel.id
  const { sales_channels } = await get("/admin/sales-channels")
  const own = sales_channels.find(({ id }) => id !== outlet).id
  const site = (channel: string, product_path: string): Storefront => ({
    name: channel,
    url: `http://localhost:9/${channel === own ? "own" : "outlet"}`,
    sales_channel_ids: [channel],
    preview_path: "/preview",
    product_path,
  })
  const inOutlet = { sales_channels: [{ id: outlet }] }
  const inNone = { sales_channels: [] }
  await addProduct("Shirt", "none", { product: { ...inOutlet } })
  await addProduct("Lamp", "none", { product: { ...inNone } })
  await addProduct("Draft", "published", { product: { status: "draft" } })
  await setStorefronts(
    page,
    site(own, "/p/:handle"),
    site(outlet, "/shop/:handle.html")
  )
  await openAdmin(page, PATH)
  const expectReason = async (title: string, reason: string) => {
    await actions(page, title).click()
    await expect(openLive(page)).toBeDisabled()
    await expect(openLive(page)).toContainText(reason)
    await expect(openLive(page)).not.toHaveAttribute("href")
    await page.keyboard.press("Escape")
    await expect(page.getByRole("menu")).toHaveCount(0)
  }

  await actions(page, "Shirt").click()
  await expect(openLive(page)).toHaveAttribute(
    "href",
    "http://localhost:9/outlet/shop/shirt.html"
  )
  await expect(openLive(page)).toHaveAttribute("target", "_blank")
  await page.keyboard.press("Escape")
  await expect(page.getByRole("menu")).toHaveCount(0)
  await expectReason("Draft", "This product isn’t published in Medusa.")
  await expectReason(
    "Lamp",
    "No storefront shows this product’s sales channels."
  )

  await setStorefronts(page)
  await page.reload()
  await expectReason("Shirt", "No storefront is set up.")

  // As for a role that may read products and no sales channels.
  await setStorefronts(page, site(outlet, "/products/:handle"))
  await page.route(LIST, async (route) => {
    const response = await route.fetch()
    const json = await response.json()
    for (const product of json.products) {
      product.sales_channel_ids = null
    }
    await route.fulfill({ response, json })
  })
  await page.reload()
  await expectReason(
    "Shirt",
    "Your role in Medusa may not see this product’s sales channels."
  )

  await page.route("**/admin/content/storefronts", (route) =>
    route.fulfill({ status: 400, json: {} })
  )
  await page.reload()
  await expectReason(
    "Shirt",
    "It isn’t known yet which storefront shows this product."
  )
})

test("unpublishing gives visitors Medusa's text again", async ({
  page,
  context,
  addProduct,
}) => {
  await addProduct("Shirt", "published")
  await addProduct("Bare", "published", { product: { description: undefined } })
  await addProduct("Towel", "draft")
  await openAdmin(page, PATH)

  // Medusa has nothing to show for this one.
  await choose(page, "Bare", "Unpublish")
  const dialog = page.getByRole("alertdialog")
  await expect(dialog).toContainText(
    "Visitors will see no description at once and in every language"
  )
  await dialog.getByRole("button", { name: "Cancel" }).click()
  await expect(dialog).toBeHidden()

  await choose(page, "Shirt", "Unpublish")
  await expect(dialog).toHaveAccessibleName(
    "Unpublish the description of Shirt?"
  )
  await expect(dialog).toContainText(
    "they get Medusa’s plain description instead, at once and in every language."
  )
  await expect(dialog).toContainText("stay here, so you can publish it again.")
  await dialog.getByRole("button", { name: "Unpublish" }).click()

  await expect(dialog).toBeHidden()
  await expect(
    page.getByText("The description of Shirt was unpublished")
  ).toBeVisible()
  await expect(cells(page, "Shirt").nth(2)).toHaveText("Draft")
  await expect(actions(page, "Shirt")).toBeFocused()
  const site = await context.newPage()
  await site.goto(`${process.env.BROWSER_TEST_STOREFRONT_URL}/products/shirt`)
  await expect(site.getByText("Medusa's text of Shirt")).toBeVisible()
  await expect(site.getByText("Rich text of Shirt")).toHaveCount(0)
  await site.close()

  for (const title of ["Shirt", "Towel"]) {
    await actions(page, title).click()
    await expect(item(page, "Unpublish")).toBeDisabled()
    await expect(item(page, "Unpublish")).toContainText(
      "This description isn’t published."
    )
    await expect(item(page, "Delete")).toBeEnabled()
    await page.keyboard.press("Escape")
    await expect(page.getByRole("menu")).toHaveCount(0)
  }

  // With a filter that it no longer passes, its row is gone.
  await filterBy(page, "Published")
  await choose(page, "Bare", "Unpublish")
  await dialog.getByRole("button", { name: "Unpublish" }).click()
  await expect(page.getByText("No results")).toBeVisible()
  await expect(page.locator(":focus")).toHaveText("Product descriptions")
})

test("deleting needs the product's name, and keeps the product", async ({
  page,
  sql,
  addProduct,
}) => {
  // A browser shows its two spaces as one.
  await addProduct("Linen  shirt", "published", {
    product: { handle: "linen-shirt" },
  })
  await addProduct("Towel", "draft")
  await openAdmin(page, PATH)

  await choose(page, "Towel", "Delete")
  const dialog = page.getByRole("alertdialog")
  const remove = dialog.getByRole("button", { name: "Delete" })
  await expect(dialog).toContainText("It can’t be undone. The product stays.")
  // Visitors have Medusa's already.
  await expect(dialog).not.toContainText("isitors")
  await page.keyboard.press("Escape")
  await expect(dialog).toBeHidden()

  await choose(page, "Linen shirt", "Delete")
  await expect(dialog).toHaveAccessibleName(
    "Delete the description of Linen shirt?"
  )
  await expect(dialog).toContainText(
    "they get Medusa’s plain description instead"
  )
  await expect(dialog.getByRole("textbox")).toBeFocused()
  await dialog.getByLabel("Type Linen shirt to confirm").fill("Linen")
  await expect(remove).toBeDisabled()
  await dialog.getByRole("textbox").fill("Linen shirt")
  await remove.click()

  await expect(dialog).toBeHidden()
  await expect(
    page.getByText("The description of Linen shirt was deleted")
  ).toBeVisible()
  await expect(cells(page, "Linen shirt")).toHaveText(
    ["Linen shirt", "Medusa's text of Linen shirt", "None yet", "–", ""],
    { useInnerText: true }
  )
  await expect(actions(page, "Linen shirt")).toBeFocused()
  const { length } = await sql(
    "select id from storefront_studio_entry where type = 'product'"
  )
  expect(length).toBe(1)

  await actions(page, "Linen shirt").click()
  for (const name of ["Unpublish", "Delete"]) {
    await expect(item(page, name)).toBeDisabled()
    await expect(item(page, name)).toContainText("No rich description yet")
  }
})

test("a user who may not see products is told so", async ({
  page,
  addProduct,
}) => {
  await addProduct("Shirt")
  // Medusa's roles are a licensed feature, so this is what it would answer.
  await page.route(LIST, (route) =>
    route.fulfill({
      status: 403,
      json: {
        type: "forbidden",
        message:
          "Insufficient permissions. Required policies: product:read",
      },
    })
  )
  await openAdmin(page, PATH)

  const alert = page.getByRole("alert")
  await expect(alert).toContainText("The products could not be loaded")
  await expect(alert).toContainText("Your role in Medusa may not see products.")
  await expect(alert).not.toContainText("policies")
  await expect(page.getByRole("table")).toHaveCount(0)

  // Any other error can go away by itself.
  await page.unroute(LIST)
  await page.route(LIST, (route) => route.fulfill({ status: 500, json: {} }))
  const again = page.getByRole("button", { name: "Try again" })
  await again.click()
  await expect(alert).toContainText("Check your connection and try again.")
  await page.unroute(LIST)
  await again.click()
  await expect(names(page)).toHaveText(["Shirt"])
})

test("the keyboard reaches all of a row", async ({
  page,
  addProduct,
  setLanguages,
}) => {
  await setLanguages(DE)
  await addProduct("Shirt", "published")
  await openAdmin(page, PATH)
  await expect(names(page)).toHaveText(["Shirt"])
  const press = async (...keys: string[]) => {
    for (const key of keys) {
      await page.keyboard.press(key)
    }
  }

  await page.getByRole("button", { name: "Sort" }).focus()
  await press("Tab")
  await expect(names(page)).toBeFocused()
  await press("Tab")
  await expect(page.getByRole("tooltip")).toHaveText(
    "German (Germany) not started"
  )
  await press("Tab")
  await expect(actions(page, "Shirt")).toBeFocused()
  await press("Enter")
  await expect(item(page, "Edit")).toBeFocused()
  await press("ArrowDown")
  await expect(openLive(page)).toBeFocused()
  await press("ArrowDown")
  await expect(item(page, "Unpublish")).toBeFocused()
  await press("ArrowDown")
  await expect(item(page, "Delete")).toBeFocused()
  await press("ArrowUp")
  await expect(item(page, "Unpublish")).toBeFocused()
  await press("Enter")
  const dialog = page.getByRole("alertdialog")
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused()
  await press("Escape")
  await expect(dialog).toBeHidden()
  await expect(actions(page, "Shirt")).toBeFocused()

  await press("Enter")
  await expect(item(page, "Edit")).toBeFocused()
  await press("End")
  await expect(item(page, "Delete")).toBeFocused()
  await press("Enter")
  await expect(dialog.getByRole("textbox")).toBeFocused()
  await page.keyboard.type("Shirt")
  await press("Enter")
  await expect(dialog).toBeHidden()
  await expect(cells(page, "Shirt").nth(2)).toHaveText("None yet")
  await expect(actions(page, "Shirt")).toBeFocused()
})

test("the list has the sizes that were drawn, also with long texts", async ({
  page,
  addProduct,
  setLanguages,
}) => {
  await setLanguages(DE)
  await addProduct("Shirt", "changed")
  await addProduct("A shirt with a name that is long ".repeat(5).trim(), "none", {
    product: { handle: "long", description: "Woven in Riga. ".repeat(60) },
  })
  await page.setViewportSize({ width: 1440, height: 900 })
  await openAdmin(page, PATH)
  await expect(rows(page)).toHaveCount(2)

  const heights = await page
    .getByRole("row")
    .evaluateAll((all) =>
      all.map((one) => Math.round(one.getBoundingClientRect().height))
    )
  expect(heights).toEqual([49, 61, 61])
  const picture = row(page, "Shirt").locator(".sfs-product-picture")
  expect(await picture.boundingBox()).toMatchObject({ width: 32, height: 32 })
  // At the width that it is drawn at, all of it is in sight.
  const room = page.locator(".sfs-table-room")
  const moves = () => room.evaluate((one) => one.scrollWidth > one.clientWidth)
  expect(await moves()).toBe(false)
  const badge = (await cells(page, "Shirt")
    .nth(2)
    .locator(".sfs-status")
    .boundingBox())!
  const next = (await cells(page, "Shirt").nth(3).boundingBox())!
  expect(Math.round(badge.height)).toBe(20)
  expect(badge.x + badge.width).toBeLessThan(next.x)

  // On a narrow screen only the list moves, and the menu stays in sight.
  await page.setViewportSize({ width: 1000, height: 900 })
  await expect.poll(moves).toBe(true)
  const menu = (await actions(page, "Shirt").boundingBox())!
  expect(menu.x + menu.width).toBeLessThanOrEqual(1000)
})

test.describe("on a phone", () => {
  test.use({ viewport: PHONE, hasTouch: true })

  test("a row has the product, and below it how far its description is", async ({
    page,
    addProduct,
    setLanguages,
  }) => {
    await setLanguages(DE)
    const LONG = "A shirt with a name that is much too long for any phone here"
    await addProduct(LONG, "published", {
      translations: { [DE]: translated("Hemd") },
    })
    await addProduct("Towel", "draft")
    await addProduct("Cushion")
    await openAdmin(page, PATH)

    await expect(rows(page)).toHaveCount(3)
    await expect(columns(page)).toHaveCount(0)
    await expect(
      page.getByRole("button", {
        name: "Storefront section: Product descriptions",
      })
    ).toBeVisible()
    for (const [title, text] of [
      ["Cushion", /^Cushion\s+No rich description yet$/],
      ["Towel", /^Towel\s+Draft\s+Translations: Not started$/],
      // As in the list of pages, only where work is left.
      [LONG, /phone here\s+Published$/],
    ] as const) {
      await expect(cells(page, title)).toHaveText([text, ""], {
        useInnerText: true,
      })
    }
    // Nothing is wider than the screen.
    const table = (await page.getByRole("table").boundingBox())!
    expect(table.x + table.width).toBeLessThanOrEqual(PHONE.width)
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth
      )
    ).toBe(true)

    await row(page, "Towel").getByRole("button", { name: /^Transl/ }).tap()
    await expect(page.getByRole("tooltip")).toHaveText(
      "German (Germany) not started"
    )
    await page.getByRole("heading", { name: "Product descriptions" }).tap()
    await expect(page.getByRole("tooltip")).toHaveCount(0)

    expect(await tapHeight(actions(page, "Towel"))).toBeGreaterThanOrEqual(44)
    await actions(page, "Towel").tap()
    await item(page, "Delete").tap()
    const dialog = page.getByRole("alertdialog")
    await expect
      .poll(async () => (await dialog.boundingBox())?.width)
      .toBe(PHONE.width - 32)
    await dialog.getByRole("textbox").fill("Towel")
    await dialog.getByRole("button", { name: "Delete" }).tap()
    await expect(dialog).toBeHidden()
    await expect(cells(page, "Towel").first()).toHaveText(
      /^Towel\s+No rich description yet$/,
      { useInnerText: true }
    )
  })
})
