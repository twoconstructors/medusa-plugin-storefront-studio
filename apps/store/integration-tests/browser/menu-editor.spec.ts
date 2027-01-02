/** The page of one menu: its items as a tree, saved, undone and published. */
import type { Page } from "@playwright/test"
import { changesDialog, ENTRIES, liveMessage, prompt, publishSummary, putFinger, startingWith, summary, tapHeight } from "./editor"
import { DE, item, PATH, test, toast } from "./menus"
import { tooWide } from "./settings"
import { expect, openAdmin, PHONE, type Row } from "./test"

const form = (page: Page) => page.locator(".sfs-menu-editor")
const button = (page: Page, name: string) =>
  form(page).getByRole("button", { name, exact: true })
const rows = (page: Page) =>
  form(page).getByRole("list", { name: "Items" }).getByRole("listitem")
const row = (page: Page, name: string) =>
  rows(page).filter({ has: page.getByText(name, { exact: true }) })
const handle = (page: Page, name: string) => button(page, `Move ${name}`)
const progress = (page: Page) => form(page).getByRole("status")
const told = (page: Page, text: string) =>
  form(page).locator("[aria-live]", { hasText: text })
const drawer = (page: Page, name = "Edit item") =>
  page.getByRole("dialog", { name })
const choice = (page: Page, name: string, title?: string) =>
  drawer(page, title).getByRole("combobox", { name })
/** The search of a field whose list is below it. */
const found = (page: Page, field: string, title?: string) =>
  drawer(page, title).getByRole("searchbox", { name: field, exact: true })
const labelField = (page: Page, title?: string) =>
  drawer(page, title).getByLabel("Label")
const save = (page: Page, title?: string) =>
  drawer(page, title).getByRole("button", { name: "Save", exact: true })

/** The tree as it is shown, such as `["Shop", ">Shirts"]`. */
const tree = (page: Page) =>
  rows(page).evaluateAll((items) =>
    items.map(
      (row) =>
        ">".repeat(Number(row.getAttribute("aria-level")) - 1) +
        row.querySelector(".sfs-menu-item-text > span")!.textContent
    )
  )
const expectTree = (page: Page, ...expected: string[]) =>
  expect.poll(() => tree(page)).toEqual(expected)

/** By its place in the menu: opens what can be done with an item. */
async function act(page: Page, name: string, action: string) {
  await button(page, `${name} actions`).click()
  await page.getByRole("menuitem", { name: action }).click()
}

async function choose(page: Page, field: string, value: string, title?: string) {
  await choice(page, field, title).click()
  await page.getByRole("option", { name: value, exact: true }).click()
}

/** Chooses from a list that is searched. */
async function pick(page: Page, field: string, value: string, title?: string) {
  await found(page, field, title).fill(value)
  await drawer(page, title)
    .getByRole("button", { name: startingWith(value) })
    .click()
}

const storedTree =
  (get: (path: string) => Promise<any>, id: string) => async () =>
    (await get(`${ENTRIES}/${id}`)).entry.draft.fields.items.map(
      ({ fields }: Row) => ">".repeat(fields.depth) + fields.label
    )

const SHOP = [
  item("Shop"),
  item("Shirts", "/shirts", 1),
  item("Table", "/table", 1),
  item("Cloths", "/cloths", 2),
  item("Bath", "/bath", 1),
  item("About", "/about"),
]

test("a new menu gets its items, and goes live", async ({
  page,
  post,
  makeProducts,
  makeCollection,
  storedMenus,
}) => {
  const { entry: about } = await post(ENTRIES, {
    type: "page",
    title: "About us",
    slug: "about-us",
  })
  await post(`${ENTRIES}/${about.id}/publish`, { revision: 1 })
  await makeCollection("Linen shirts")
  await makeProducts({ title: "Runner", handle: "runner", status: "draft" })
  await openAdmin(page, PATH)
  await page.getByRole("button", { name: "Create menu" }).click()
  await page.getByRole("dialog").getByLabel("Name").fill("Main menu")
  await page.keyboard.press("Enter")

  await expect(toast(page, "Main menu was created")).toBeVisible()
  await expect(page).toHaveURL(/\/app\/storefront\/menus\/sfentry_/)
  await expect(
    page.getByRole("heading", { name: "Main menu" })
  ).toBeVisible()
  await expect(form(page)).toContainText("No items yet")
  await expect(form(page).locator("dl")).toHaveText(
    /^PlaceHeaderLast publishedNot yet$/
  )
  await expect(button(page, "Add item")).toBeFocused()

  // A heading needs a label.
  const ADD = "Add item"
  await button(page, "Add item").click()
  await expect(choice(page, "Links to", ADD)).toBeFocused()
  await choose(page, "Links to", "Heading with no link", ADD)
  await expect(save(page, ADD)).toBeDisabled()
  await labelField(page, ADD).fill("Shop")
  await page.keyboard.press("Enter")
  await expect(drawer(page, ADD)).toBeHidden()
  await expect(button(page, "Edit Shop")).toBeFocused()

  // What has a name of its own needs none.
  await button(page, "Add item").click()
  await choose(page, "Links to", "Collection", ADD)
  await expect(save(page, ADD)).toBeDisabled()
  await pick(page, "Collection", "Linen shirts", ADD)
  await expect(labelField(page, ADD)).toHaveAttribute(
    "placeholder",
    "Linen shirts"
  )
  // Without other languages, there is nothing to compare.
  await expect(drawer(page, ADD)).not.toContainText("What visitors see")
  await save(page, ADD).click()

  await button(page, "Add item").click()
  await choose(page, "Links to", "Product", ADD)
  await pick(page, "Product", "Runner", ADD)
  await save(page, ADD).click()

  await button(page, "Add item").click()
  await pick(page, "Page", "About us", ADD)
  await save(page, ADD).click()

  await button(page, "Add item").click()
  await choose(page, "Links to", "Web address", ADD)
  await drawer(page, ADD).getByLabel("Web address").fill("example.com")
  await expect(save(page, ADD)).toBeDisabled()
  await labelField(page, ADD).fill("Blog")
  await save(page, ADD).click()
  await expect(drawer(page, ADD).getByText(/^Start the link with/)).toBeVisible()
  await drawer(page, ADD)
    .getByLabel("Web address")
    .fill("https://blog.example.com")
  await save(page, ADD).click()

  await expectTree(page, "Shop", "Linen shirts", "Runner", "About us", "Blog")
  await act(page, "Linen shirts", "Put under the item above")
  await act(page, "Runner", "Put under the item above")
  await expectTree(page, "Shop", ">Linen shirts", ">Runner", "About us", "Blog")
  await expect(row(page, "Shop")).toContainText("A heading with no link")
  await expect(row(page, "About us")).toContainText("/about-us")
  await expect(row(page, "Runner")).toContainText("Hidden: product is a draft")
  await expect(row(page, "Blog")).toContainText("https://blog.example.com")
  await expect(progress(page)).toHaveText("Saved")

  await button(page, "Publish").click()
  await expect(summary(page)).toContainText("This menu goes live")
  await expect(summary(page)).toContainText(
    "It goes live for all sales channels that have no menu of their own in the place “Header”."
  )
  await publishSummary(page)
  await expect(liveMessage(page, "Main menu").first()).toBeVisible()
  await expect(form(page).getByText("Published", { exact: true })).toBeVisible()
  await expect(form(page).locator("dl")).toContainText(/Today, \d\d:\d\d/)
  expect((await storedMenus())[0].status).toBe("published")

  // What is different is told as one list.
  await act(page, "Blog", "Remove")
  await prompt(page).getByRole("button", { name: "Remove" }).click()
  await button(page, "Publish").click()
  await expect(summary(page).getByRole("listitem")).toHaveText([/^Items/])
})

test("a branch is dragged with the mouse, up, down and to the sides", async ({
  page,
  get,
  makeMenu,
}) => {
  const id = await makeMenu("Main menu", { items: SHOP })
  const stored = storedTree(get, id)
  await openAdmin(page, `${PATH}/${id}`)
  await expectTree(page, "Shop", ">Shirts", ">Table", ">>Cloths", ">Bath", "About")

  const drag = async (name: string, x: number, y: number) => {
    const box = (await handle(page, name).boundingBox())!
    const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(from.x + x, from.y + y, { steps: 10 })
  }
  const height = (await rows(page).first().boundingBox())!.height

  // Past "Bath", with what is below it.
  await drag("Table", 0, 2 * height + 10)
  await expect(told(page, "Table would be 3 of 3 under Shop.")).toBeAttached()
  await expect(row(page, "Bath")).toHaveAttribute("data-line", "after")
  await page.mouse.up()
  await expectTree(page, "Shop", ">Shirts", ">Bath", ">Table", ">>Cloths", "About")
  await expect(handle(page, "Table")).toBeFocused()

  // To the right, below the one above it.
  await drag("About", 70, 0)
  await page.mouse.up()
  await expectTree(page, "Shop", ">Shirts", ">Bath", ">Table", ">>Cloths", ">>About")
  // To the left, only as far as nothing below would change its parent.
  await drag("Bath", -40, 0)
  await page.mouse.up()
  await expect(told(page, "Bath stays where it was.")).toBeAttached()

  // Escape puts it back.
  await drag("Shirts", 0, 3 * height)
  await page.keyboard.press("Escape")
  await page.mouse.up()
  await expectTree(page, "Shop", ">Shirts", ">Bath", ">Table", ">>Cloths", ">>About")
  await expect(progress(page)).toHaveText("Saved")
  expect(await stored()).toEqual(await tree(page))

  // Each move is one step back.
  await page.keyboard.press("ControlOrMeta+z")
  await expectTree(page, "Shop", ">Shirts", ">Bath", ">Table", ">>Cloths", "About")
  await expect(button(page, "Edit About")).toBeFocused()
  await page.keyboard.press("ControlOrMeta+z")
  await expectTree(page, "Shop", ">Shirts", ">Table", ">>Cloths", ">Bath", "About")
  await page.keyboard.press("ControlOrMeta+Shift+z")
  await expectTree(page, "Shop", ">Shirts", ">Bath", ">Table", ">>Cloths", "About")

  // To the very top, and to the very bottom.
  await drag("About", 0, -6 * height)
  await page.mouse.up()
  await expectTree(page, "About", "Shop", ">Shirts", ">Bath", ">Table", ">>Cloths")
  await drag("About", 0, 8 * height)
  await page.mouse.up()
  await expectTree(page, "Shop", ">Shirts", ">Bath", ">Table", ">>Cloths", "About")
})

test("the keyboard moves an item in the same way", async ({
  page,
  get,
  makeMenu,
}) => {
  const id = await makeMenu("Main menu", { items: SHOP })
  await openAdmin(page, `${PATH}/${id}`)
  await handle(page, "About").focus()
  await page.keyboard.press("Space")
  await expect(
    told(page, "About is picked up. It is 2 of 2 on the first level.")
  ).toBeAttached()
  await page.keyboard.press("ArrowUp")
  await expect(told(page, "About would be 3 of 4 under Shop.")).toBeAttached()
  await page.keyboard.press("ArrowRight")
  await expect(told(page, "About would be 2 of 2 under Table.")).toBeAttached()
  await page.keyboard.press("Enter")
  await expect(handle(page, "About")).toBeFocused()
  await expectTree(page, "Shop", ">Shirts", ">Table", ">>Cloths", ">>About", ">Bath")
  await page.keyboard.press("ControlOrMeta+z")
  await expectTree(page, "Shop", ">Shirts", ">Table", ">>Cloths", ">Bath", "About")
  // Otherwise the undo can take the focus from the next button.
  await expect(button(page, "Edit About")).toBeFocused()

  // Escape, and leaving the button, put it back.
  await handle(page, "Shirts").focus()
  await page.keyboard.press("Space")
  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("Escape")
  await expect(told(page, "Shirts stays where it was.")).toBeAttached()
  await page.keyboard.press("Space")
  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("Tab")
  await expectTree(page, "Shop", ">Shirts", ">Table", ">>Cloths", ">Bath", "About")

  // In one step, from any button of the row.
  await button(page, "Edit Table").focus()
  await page.keyboard.press("Alt+ArrowUp")
  await expectTree(page, "Shop", ">Table", ">>Cloths", ">Shirts", ">Bath", "About")
  await expect(button(page, "Edit Table")).toBeFocused()
  await page.keyboard.press("Alt+ArrowLeft")
  await expectTree(page, "Shop", ">Shirts", ">Bath", "Table", ">Cloths", "About")
  await expect(page).toHaveURL(new RegExp(`${id}$`))
  await expect(progress(page)).toHaveText("Saved")
  expect(await storedTree(get, id)()).toEqual(await tree(page))

  // What cannot be done says why.
  await button(page, "Shop actions").click()
  await expect(
    page.getByRole("menuitem", { name: /Move up/ })
  ).toContainText("This is the first one here.")
  await expect(
    page.getByRole("menuitem", { name: /Move one level out/ })
  ).toContainText("This is on the first level already.")
})

test("the keyboard brings the place it has reached into sight", async ({
  page,
  makeMenu,
}) => {
  const names = Array.from({ length: 20 }, (_, index) => `Item ${index}`)
  const id = await makeMenu("Main menu", { items: names.map((n) => item(n)) })
  await openAdmin(page, `${PATH}/${id}`)
  await expect(row(page, "Item 19")).not.toBeInViewport()
  await handle(page, "Item 0").focus()
  await page.keyboard.press("Space")
  for (let step = 1; step < 20; step++) {
    await page.keyboard.press("ArrowDown")
  }
  await expect(
    told(page, "Item 0 would be 20 of 20 on the first level.")
  ).toBeAttached()
  await expect(row(page, "Item 19")).toBeInViewport({ ratio: 1 })
  await page.keyboard.press("Enter")
  await expect.poll(() => tree(page)).toEqual([...names.slice(1), "Item 0"])
})

test("what is typed in the drawer outlives someone else's save", async ({
  page,
  get,
  post,
  makeMenu,
}) => {
  const id = await makeMenu("Main menu", { items: [item("Shop"), item("About")] })
  await openAdmin(page, `${PATH}/${id}`)
  await expectTree(page, "Shop", "About")
  const { draft } = (await get(`${ENTRIES}/${id}`)).entry
  await post(`${ENTRIES}/${id}`, {
    revision: draft.revision,
    title: "Main menu",
    fields: draft.fields,
  })
  // The save of this is refused, a moment later.
  await button(page, "Edit About").focus()
  await page.keyboard.press("Alt+ArrowUp")
  await button(page, "Edit Shop").click()
  await labelField(page).fill("Store")
  await expect(changesDialog(page)).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(changesDialog(page)).toBeHidden()
  await expect(labelField(page)).toHaveValue("Store")
  await drawer(page).getByRole("button", { name: "Cancel" }).click()
  await button(page, "Edit Shop").click()
  await expect(labelField(page)).toHaveValue("Shop")
})

test("an item is edited in its drawer, and removed with what is below it", async ({
  page,
  get,
  makeMenu,
  setLanguages,
}) => {
  await setLanguages(DE)
  const id = await makeMenu("Main menu", {
    items: [...SHOP.slice(0, 5), item("About", "/about", 0, "Über uns")],
  })
  await openAdmin(page, `${PATH}/${id}`)
  await button(page, "Edit About").click()
  // The drawer hides the page from a reader.
  await expect(form(page).locator("[data-current=true]")).toContainText("About")
  await expect(drawer(page).getByRole("table").getByRole("row")).toHaveText([
    /About$/,
    /^GermanÜber uns$/,
  ])
  await labelField(page).fill("Company")
  await expect(drawer(page).getByRole("table").getByRole("row").first())
    .toContainText("Company")
  await drawer(page).getByRole("button", { name: "Cancel" }).click()
  await expect(button(page, "Edit About")).toBeFocused()

  await button(page, "Edit About").click()
  await labelField(page).fill("Company")
  await drawer(page).getByLabel("Web address").fill("/company")
  await save(page).click()
  await expect(button(page, "Edit Company")).toBeFocused()
  await expect(progress(page)).toHaveText("Saved")
  const { entry } = await get(`${ENTRIES}/${id}`)
  expect(entry.draft.fields.items[5].fields).toMatchObject({
    label: "Company",
    link: "/company",
  })

  await button(page, "Edit Shop").click()
  await drawer(page).getByRole("button", { name: "Remove item" }).click()
  await expect(prompt(page)).toContainText(
    "It is removed with the 4 items under it, and with their translations."
  )
  await prompt(page).getByRole("button", { name: "Cancel" }).click()
  await expect(button(page, "Edit Shop")).toBeFocused()
  await act(page, "Shop", "Remove")
  await prompt(page).getByRole("button", { name: "Remove" }).click()
  await expectTree(page, "Company")
  await expect(button(page, "Edit Company")).toBeFocused()
  await page.keyboard.press("ControlOrMeta+z")
  await expectTree(page, "Shop", ">Shirts", ">Table", ">>Cloths", ">Bath", "Company")
})

test("a row says why visitors do not get it, and a publish what to fix", async ({
  page,
  post,
  remove,
  makeProducts,
  makeCollection,
  makeChannel,
  makeMenu,
}) => {
  const wholesale = await makeChannel("Wholesale")
  const [trade] = await makeProducts({
    title: "Trade cloth",
    handle: "trade-cloth",
    sales_channels: [{ id: wholesale }],
  })
  const [runner] = await makeProducts({ title: "Runner", handle: "runner" })
  const old = await makeCollection("Old collection")
  const { entry: draft } = await post(ENTRIES, {
    type: "page",
    title: "Later",
    slug: "later",
  })
  const id = await makeMenu("Main menu", {
    items: [
      item("", `page:${draft.id}`),
      item("Below", "/below", 1),
      item("Trade below", `product:${trade}`, 1),
      item("", `product:${trade}`),
      item("Care", "/care", 1),
      item("", `product:${runner}`),
      item("", `collection:${old}`),
    ],
  })
  await remove(`/admin/collections/${old}`)
  await openAdmin(page, `${PATH}/${id}`)

  await expect(row(page, "Later")).toContainText("Hidden: page isn’t published")
  await expect(row(page, "Below")).toContainText("Hidden with Later")
  // Nobody gets it, though some channels have the product.
  await expect(row(page, "Trade below")).toContainText("Hidden with Later")
  await expect(row(page, "Trade cloth")).toContainText(/Hidden in (?!Wholesale)/)
  await expect(row(page, "Care")).toContainText(/Hidden in .+ with Trade cloth/)
  await expect(row(page, "Runner")).toContainText("/products/runner")
  await expect(row(page, "Deleted collection")).toContainText("Hidden: deleted")

  await button(page, "Publish").click()
  await publishSummary(page)
  const problems = page.getByRole("region").filter({ hasText: "to publish" })
  await expect(problems.getByRole("button")).toHaveCount(1)
  await expect(row(page, "Deleted collection").locator(".sfs-error")).toBeVisible()
  await problems.getByRole("button").click()
  await expect(drawer(page)).toBeVisible()
  await expect(found(page, "Collection")).toHaveAttribute("aria-invalid", "true")
  await drawer(page).getByRole("button", { name: "Remove item" }).click()
  await prompt(page).getByRole("button", { name: "Remove" }).click()
  await expect(problems).toHaveCount(0)
  await button(page, "Publish").click()
  await publishSummary(page)
  await expect(liveMessage(page, "Main menu").first()).toBeVisible()
})

test("a menu is renamed and deleted from its page", async ({
  page,
  makeMenu,
  storedMenus,
}) => {
  const id = await makeMenu("Main menu", { items: [item("Shop")] })
  await openAdmin(page, PATH)
  await page.getByRole("link", { name: "Main menu" }).click()
  const actions = button(page, "Menu actions")
  await actions.click()
  await page.getByRole("menuitem", { name: "Rename" }).click()
  const name = prompt(page).getByRole("textbox", { name: "Name" })
  const rename = prompt(page).getByRole("button", { name: "Rename" })
  await expect(name).toHaveValue("Main menu")
  await name.fill("  ")
  await expect(rename).toBeDisabled()
  await name.fill(" Top menu ")
  await rename.click()
  await expect(page.getByRole("heading", { name: "Top menu" })).toBeVisible()
  await expect(actions).toBeFocused()
  await expect(progress(page)).toHaveText("Saved")
  // The breadcrumb too.
  await expect(page.getByText("Top menu", { exact: true })).toHaveCount(2)

  await actions.click()
  await page.getByRole("menuitem", { name: "Delete" }).click()
  await prompt(page).getByRole("textbox").fill("Top menu")
  await prompt(page).getByRole("button", { name: "Delete" }).click()
  await expect(toast(page, "Top menu was deleted")).toBeVisible()
  await expect(page).toHaveURL(`/app${PATH}`)
  await expect(page.getByText("No menus yet")).toBeVisible()
  expect(await storedMenus()).toEqual([])

  await page.goto(`/app${PATH}/${id}`)
  await expect(page.getByText("This menu doesn’t exist")).toBeVisible()
  await page.getByRole("button", { name: "Back to the menus" }).click()
  await expect(page).toHaveURL(`/app${PATH}`)
})

test.describe("on a phone", () => {
  test.use({ viewport: PHONE, hasTouch: true })

  test("a finger drags an item, and all fits", async ({ page, makeMenu }) => {
    const LONG = "A label that is much too long for the screen of a phone"
    const id = await makeMenu("Main menu", {
      items: [...SHOP, item(LONG, "/long-address/of/a/page/in/the/store")],
    })
    await openAdmin(page, `${PATH}/${id}`)
    await expect(rows(page)).toHaveCount(7)
    expect(await tooWide(page, ".sfs-menu-editor")).toEqual([])
    for (const name of [`Edit ${LONG}`, `${LONG} actions`]) {
      expect(await tapHeight(button(page, name))).toBeGreaterThanOrEqual(44)
    }

    const { height } = (await rows(page).first().boundingBox())!
    const box = (await handle(page, "Shirts").boundingBox())!
    const finger = await putFinger(page, {
      x: box.x + box.width / 2,
      y: box.y + box.height / 2,
    })
    await finger.moveBy(0, height * 2 + 20)
    await finger.lift()
    await expectTree(page, "Shop", ">Table", ">>Cloths", ">Shirts", ">Bath", "About", LONG)

    await button(page, "Edit Shirts").click()
    // It slides in.
    await expect.poll(() => tooWide(page, "[role=dialog]")).toEqual([])
    expect(await tapHeight(save(page))).toBeGreaterThanOrEqual(44)
  })
})
