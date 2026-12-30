/** The list of menus, and making and deleting one. */
import type { Page } from "@playwright/test"
import {
  ENTRIES,
  loseNextAnswer,
  prompt,
  tapHeight,
  watchChanges,
} from "./editor"
import { DE, FIRST_CHANNEL, item, PATH, test, toast } from "./menus"
import { tooWide } from "./settings"
import { expect, openAdmin, PHONE } from "./test"

const LIST = "**/admin/content/entries?*"
const CHANNELS = "**/admin/sales-channels?**"
const ALL = "All channels without their own"

const rows = (page: Page) => page.locator("tbody").getByRole("row")
const names = (page: Page) => page.locator("tbody .sfs-title > a")
const columns = (page: Page) => page.getByRole("columnheader")
/** What is in the cells of a row, without its menu. */
const cells = async (page: Page, name: string) =>
  (
    await rows(page).filter({ hasText: name }).getByRole("cell").allInnerTexts()
  ).slice(1, -1)
const drawer = (page: Page) => page.getByRole("dialog", { name: "Create menu" })
const nameField = (page: Page) => drawer(page).getByLabel("Name")
const choice = (page: Page, name: string) =>
  drawer(page).getByRole("combobox", { name })
const radio = (page: Page, name: string) =>
  drawer(page).getByRole("radio", { name })
const createButton = (page: Page) =>
  drawer(page).getByRole("button", { name: "Create", exact: true })
const option = (page: Page, name: string) =>
  page.getByRole("option", { name, exact: true })

async function open(page: Page, button = "Create") {
  await page.getByRole("button", { name: button, exact: true }).click()
  await expect(nameField(page)).toBeFocused()
}

async function choose(page: Page, name: string, value: string) {
  await choice(page, name).click()
  await option(page, value).click()
}

async function askToDelete(page: Page, name: string) {
  await page.getByRole("button", { name: `Actions for ${name}` }).click()
  await page.getByRole("menuitem", { name: "Delete" }).click()
}

/** A new menu is opened, to get its items. */
async function backToList(page: Page) {
  await expect(page).toHaveURL(/\/menus\/sfentry_/)
  await page.getByRole("link", { name: "Menus", exact: true }).last().click()
  await expect(page).toHaveURL(`/app${PATH}`)
  await names(page).first().waitFor()
}

async function remove(page: Page, name: string) {
  await prompt(page).getByRole("textbox").fill(name)
  await prompt(page).getByRole("button", { name: "Delete" }).click()
}

test("a store with one channel makes its first menus", async ({
  page,
  storedMenus,
}) => {
  await openAdmin(page, "/storefront/pages")
  await page.getByRole("link", { name: "Menus", exact: true }).click()
  await expect(page).toHaveURL(`/app${PATH}`)
  await expect(page).toHaveTitle("Menus - Medusa")
  await expect(page.getByText("No menus yet")).toBeVisible()
  await expect(page.getByRole("searchbox")).toHaveCount(0)

  await open(page, "Create menu")
  await expect(createButton(page)).toBeDisabled()
  await expect(drawer(page)).toContainText("Only shown in this admin")
  await expect(choice(page, "Place")).toHaveText("Header")
  // There is only one channel, and nothing to copy.
  await expect(drawer(page).getByRole("radio")).toHaveCount(0)
  await expect(choice(page, "Start from")).toBeDisabled()
  await nameField(page).fill("  Main menu ")
  await page.keyboard.press("Enter")

  await expect(toast(page, "Main menu was created")).toBeVisible()
  await expect(drawer(page)).toBeHidden()
  await backToList(page)
  await expect(columns(page)).toHaveText([
    "Name",
    "Place",
    "Items",
    "Status",
    "Actions",
  ])
  expect(await cells(page, "Main menu")).toEqual(["Header", "0", "Draft"])

  // The header has its menu, so the next one is for the footer.
  await open(page)
  await expect(choice(page, "Place")).toHaveText("Footer")
  await choice(page, "Place").click()
  await expect(option(page, "Header (has its menu)")).toBeDisabled()
  await page.keyboard.press("Escape")
  await nameField(page).fill("Links")
  await createButton(page).click()
  await backToList(page)
  await expect(names(page)).toHaveText(["Links", "Main menu"])

  // Now every place has one.
  await open(page)
  await nameField(page).fill("Third")
  await expect(createButton(page)).toBeDisabled()
  await drawer(page).getByRole("button", { name: "Cancel" }).click()
  expect(
    (await storedMenus()).map(({ draft, placements }) => [
      draft.title,
      placements[0].role,
      placements[0].sales_channel_id,
    ])
  ).toEqual([
    ["Links", "menu:footer", null],
    ["Main menu", "menu:header", null],
  ])
})

test("the list tells the menus apart, and finds them", async ({
  page,
  makeChannel,
  makeMenu,
  setLanguages,
  get,
  post,
}) => {
  await setLanguages(DE)
  const wholesale = await makeChannel("Wholesale")
  const main = await makeMenu("Main menu", {
    items: [item("Shop", "/shop", 0, "Laden"), item("Shirts", "/shirts", 1)],
    isLive: true,
  })
  const { entry } = await get(`${ENTRIES}/${main}`)
  await post(`${ENTRIES}/${main}`, {
    revision: entry.draft.revision,
    title: "Main menu",
    fields: { items: [item("Shop", "/shop")] },
  })
  await makeMenu("Wholesale menu", {
    sales_channel_id: wholesale,
    items: [item("Care", "/care", 0, "Pflege")],
    isLive: true,
  })
  await makeMenu("Links", { role: "footer" })
  await openAdmin(page, PATH)

  await expect(names(page)).toHaveText(["Links", "Main menu", "Wholesale menu"])
  await expect(columns(page)).toHaveText([
    "Name",
    "Place",
    "Used by",
    "Items",
    "Status",
    "Translations",
    "Actions",
  ])
  expect(await cells(page, "Main menu")).toEqual([
    "Header",
    ALL,
    "1",
    "Unpublished changes",
    "Not started",
  ])
  expect(await cells(page, "Wholesale menu")).toEqual([
    "Header",
    "Wholesale",
    "1",
    "Published",
    "All ready",
  ])

  await page.getByRole("button", { name: "Add filter" }).click()
  await page.getByRole("menuitem", { name: "Place" }).click()
  await page
    .getByRole("dialog", { name: "Place" })
    .getByRole("button", { name: "Header" })
    .click()
  await page.keyboard.press("Escape")
  await expect(names(page)).toHaveText(["Main menu", "Wholesale menu"])
  await expect(page).toHaveURL(/[?&]role=header/)
  await page.reload()
  await expect(names(page)).toHaveText(["Main menu", "Wholesale menu"])
  await page.goto(`/app${PATH}?status=published`)
  await expect(names(page)).toHaveText(["Wholesale menu"])
  await page.goto(`/app${PATH}?translations=not_started`)
  await expect(names(page)).toHaveText(["Main menu"])
  await page.goto(`/app${PATH}?q=nothing`)
  await expect(page.getByText("No results")).toBeVisible()
})

test("a channel gets a copy of the default menu", async ({
  page,
  makeChannel,
  makeMenu,
  storedMenus,
  get,
}) => {
  const popUp = await makeChannel("Pop-up shop")
  const wholesale = await makeChannel("Wholesale")
  await makeMenu("Main menu", { items: [item("Shop", "/shop")] })
  await makeMenu("Trade", { sales_channel_id: wholesale })
  await openAdmin(page, PATH)

  await open(page)
  // The footer has none, so that is the place that is offered.
  await expect(choice(page, "Place")).toHaveText("Footer")
  await expect(radio(page, ALL)).toBeChecked()
  await expect(choice(page, "Start from")).toHaveText("An empty menu")
  await choose(page, "Place", "Header")
  await expect(radio(page, ALL)).toBeDisabled()
  await expect(drawer(page)).toContainText(
    "Main menu already does this. To change it, edit that menu."
  )
  await expect(radio(page, "One sales channel")).toBeChecked()
  await expect(choice(page, "Start from")).toHaveText("A copy of Main menu")
  await nameField(page).fill("Pop-up menu")
  await expect(createButton(page)).toBeDisabled()
  await choice(page, "Sales channel").click()
  await expect(option(page, "Wholesale (has Trade)")).toBeDisabled()
  await option(page, "Pop-up shop").click()
  await createButton(page).click()

  await expect(toast(page, "Pop-up menu was created")).toBeVisible()
  await backToList(page)
  expect(await cells(page, "Pop-up menu")).toEqual([
    "Header",
    "Pop-up shop",
    "1",
    "Draft",
  ])
  const made = (await storedMenus()).find(
    ({ draft }) => draft.title === "Pop-up menu"
  )
  expect(made.placements[0].sales_channel_id).toBe(popUp)
  const { entry } = await get(`${ENTRIES}/${made.id}`)
  expect(entry.draft.fields.items[0].fields.label).toBe("Shop")
})

test("a create whose answer is lost makes no second menu", async ({
  page,
  makeChannel,
  storedMenus,
}) => {
  await makeChannel("Wholesale")
  await openAdmin(page, PATH)
  await open(page, "Create menu")
  await nameField(page).fill("Main menu")
  await loseNextAnswer(page)
  await createButton(page).click()

  await expect(drawer(page).getByRole("alert")).toBeVisible()
  await expect(names(page)).toHaveText(["Main menu"])
  await expect(radio(page, ALL)).toBeChecked()
  const sent = watchChanges(page)
  await createButton(page).click()
  await expect(
    toast(page, "Main menu was there already, so no other menu was created")
  ).toBeVisible()
  await backToList(page)
  expect(sent).toEqual([])
  expect(await storedMenus()).toHaveLength(1)
})

test("a delete says what storefronts have then", async ({
  page,
  makeChannel,
  makeMenu,
  storedMenus,
}) => {
  const popUp = await makeChannel("Pop-up shop")
  const wholesale = await makeChannel("Wholesale")
  await makeMenu("Main menu", { isLive: true })
  await makeMenu("Pop-up menu", { sales_channel_id: popUp, isLive: true })
  await makeMenu("Trade", { sales_channel_id: wholesale })
  await makeMenu("Trade links", {
    role: "footer",
    sales_channel_id: wholesale,
    isLive: true,
  })
  await openAdmin(page, PATH)

  for (const [name, text] of [
    ["Main menu", /^Sales channels without a menu of their own have none/],
    ["Pop-up menu", "Main menu takes over at once in Pop-up shop."],
    ["Trade", "It was never published, so nothing changes on the storefront."],
    [
      "Trade links",
      "Wholesale has no menu in the place “Footer” from then on.",
    ],
  ] as const) {
    await page
      .getByRole("button", { name: `Actions for ${name}`, exact: true })
      .click()
    await page.getByRole("menuitem", { name: "Delete" }).click()
    await expect(prompt(page).getByText(text)).toBeVisible()
    await prompt(page).getByRole("button", { name: "Cancel" }).click()
    await expect(prompt(page)).toBeHidden()
  }

  await askToDelete(page, "Main menu")
  await remove(page, "Main menu")
  await expect(toast(page, "Main menu was deleted")).toBeVisible()
  await expect(names(page)).toHaveText(["Pop-up menu", "Trade", "Trade links"])
  expect(await storedMenus()).toHaveLength(3)

  // It is gone, though nobody was told.
  await loseNextAnswer(page)
  await askToDelete(page, "Pop-up menu")
  await remove(page, "Pop-up menu")
  await expect(toast(page, "Pop-up menu was deleted")).toBeVisible()
  await expect(names(page)).toHaveText(["Trade", "Trade links"])
})

test("a delete does not guess at menus that could not be loaded", async ({
  page,
  makeChannel,
  makeMenu,
}) => {
  const popUp = await makeChannel("Pop-up shop")
  await makeMenu("Main menu", { isLive: true })
  await makeMenu("Pop-up menu", { sales_channel_id: popUp, isLive: true })
  await page.route("**/admin/content/entries?*limit=100*", (route) =>
    route.fulfill({ status: 500, json: {} })
  )
  await openAdmin(page, PATH)
  await askToDelete(page, "Pop-up menu")
  await expect(prompt(page)).toContainText(
    "The default menu of the place “Header” takes over at once in Pop-up shop, if one is published."
  )
})

test("a failure says what is wrong", async ({ page, makeMenu, makeChannel }) => {
  await makeChannel("Wholesale")
  await makeMenu("Main menu")
  await page.route(LIST, (route) => route.fulfill({ status: 500, json: {} }))
  await openAdmin(page, PATH)
  await expect(page.getByText("The menus could not be loaded")).toBeVisible({
    timeout: 20_000,
  })
  await page.unroute(LIST)
  await page.getByRole("button", { name: "Try again" }).click()
  await expect(names(page)).toHaveText(["Main menu"])

  // Medusa's roles are a licensed feature, so this is what it would answer.
  await page.route(CHANNELS, (route) =>
    route.fulfill({
      status: 403,
      json: { type: "forbidden", message: "Forbidden" },
    })
  )
  await page.reload()
  await expect(names(page)).toHaveText(["Main menu"])
  expect(await cells(page, "Main menu")).toContain(ALL)
  await open(page)
  await expect(radio(page, "One sales channel")).toBeDisabled()
  await nameField(page).fill("Links")
  await createButton(page).click()
  await backToList(page)
  await expect(names(page)).toHaveText(["Links", "Main menu"])
})

test.describe("on a phone", () => {
  test.use({ viewport: PHONE, hasTouch: true })

  test("a row has the place below the name, and all fits", async ({
    page,
    makeChannel,
    makeMenu,
  }) => {
    await makeChannel("Wholesale")
    const LONG = "A menu with a name that is much too long for any phone here"
    await makeMenu(LONG)
    await openAdmin(page, PATH)

    await expect(names(page)).toHaveText([LONG])
    await expect(columns(page)).toHaveCount(0)
    await expect(page.getByText(`Header, ${ALL}`)).toBeVisible()
    expect(await tooWide(page, "main")).toEqual([])
    expect(
      await tapHeight(page.getByRole("button", { name: `Actions for ${LONG}` }))
    ).toBeGreaterThanOrEqual(44)
    await open(page)
    await choose(page, "Place", "Header")
    await expect(choice(page, "Sales channel")).toBeVisible()
    expect(await tooWide(page, "[role=dialog]")).toEqual([])
    await expect(createButton(page)).toBeInViewport()
  })
})
