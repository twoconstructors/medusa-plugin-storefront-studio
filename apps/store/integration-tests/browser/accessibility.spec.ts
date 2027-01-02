/**
 * Every screen of the plugin, and the example storefront, against the rules of
 * WCAG 2.2 AA that a program can check, in the light and in the dark theme. How
 * they work with the keyboard is in the tests of each screen.
 */
import AxeBuilder from "@axe-core/playwright"
import type { Locator, Page } from "@playwright/test"
import { addUser, answerOf, button, changesDialog, editor, ENTRIES, field, progress, prompt, richText, startingWith, summary, tab, toggle } from "./editor"
import { CATEGORIES, makeCategory, makePost, POSTS } from "./blog"
import { fileOf, picker, storeImage } from "./images"
import { item, test } from "./menus"
import { setStorefronts } from "./preview"
import { actAs, MEDUSAS } from "./roles"
import { collectionField, collections, productPicker, source } from "./products"
import { inDays, note, refuse } from "./schedules"
import { bar, selectRow } from "./selection"
import { makeShop, SHOP, SHOPS } from "./shops"
import { expect, openAdmin, PHONE, setLocales } from "./test"

const DE = "de-DE"
const RULES = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]
/** Medusa's own menu and top bar, and all that is behind a dialog. */
const MEDUSAS_OWN = [
  // The picture in its field for a search.
  ".pointer-events-none[role=img]",
  // The X of its drawers, which has a name from Medusa 2.23.2 on.
  "kbd + button:not([aria-label])",
  // The parts of a date in its field, which are as narrow as their digits. The calendar
  // beside them chooses the same day.
  ".sfs-time [role=spinbutton]",
  "aside",
  ".grid-cols-2.border-b:has(ol)",
  "[data-aria-hidden=true]",
]
/** The rest of a product's page is Medusa's. */
const OUR_SECTION = { only: "section:has(> .sfs-record-section-header)" }

/** What is wrong on the screen now, in both themes, one line for each element. */
async function problemsIn(
  page: Page,
  { themes = ["light", "dark"], only }: { themes?: string[]; only?: string }
) {
  // Colours that are still changing would be measured half-way.
  await page.addStyleTag({
    content: "* { transition: none !important; animation: none !important }",
  })
  // Nor what is under the mouse.
  await page.mouse.move(0, 0)
  const found: string[] = []
  for (const theme of themes) {
    await page.evaluate((name) => {
      document.documentElement.classList.remove("light", "dark")
      document.documentElement.classList.add(name)
    }, theme)
    const axe = new AxeBuilder({ page }).withTags(RULES)
    if (only) {
      axe.include(only)
    }
    MEDUSAS_OWN.forEach((selector) => axe.exclude(selector))
    const { violations } = await axe.analyze()
    for (const { id, nodes } of violations) {
      for (const { target, html, failureSummary } of nodes) {
        found.push(
          `${theme}: ${id}: ${target.join(" ")}\n  ${html.slice(0, 200)}\n  ${failureSummary}`
        )
      }
    }
  }
  return found
}

/**
 * `shown` is only there once the screen is, or another one would be checked. All
 * that is wrong is told at the end, and not only the first of it.
 */
async function check(
  screen: string,
  shown: Locator,
  options: Parameters<typeof problemsIn>[1] = {}
) {
  await expect(shown.first(), screen).toBeVisible()
  expect.soft(await problemsIn(shown.page(), options), screen).toEqual([])
}

const dialog = (page: Page, name: string | RegExp) =>
  page.getByRole("dialog", { name })
const menuItem = (page: Page, name: string | RegExp) =>
  page.getByRole("menuitem", { name })
const press = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true }).click()
const versions = (page: Page) => page.locator(".sfs-version-row")
/** Publishes what is stored, once more. */
const publishAgain = async (
  post: (path: string, body: object) => Promise<any>,
  id: string,
  revision: number,
  draft: object
) => {
  await post(`${ENTRIES}/${id}`, { revision, ...draft })
  await post(`${ENTRIES}/${id}/publish`, { revision: revision + 1 })
}

/** A page with every block of the plugin, live, and with a language. */
async function makePage(
  post: (path: string, body: object) => Promise<any>,
  { image, product }: { image: string; product: string }
): Promise<string> {
  const link = "https://example.com"
  const blocks = [
    ["hero", { heading: "Linen", text: "From Riga", image, button_label: "Shop", button_link: link }],
    ["product_grid", { heading: "New", source: "products", products: [product] }],
    [
      "image_with_text",
      {
        image,
        heading: "Our loom",
        text: "Since 1920",
        image_side: "left",
        button_label: "Read on",
        button_link: link,
      },
    ],
    ["rich_text", { content: richText("Made by hand") }],
    ["faq", { heading: "Questions", questions: [{ fields: { question: "Do you ship?", answer: "Yes" } }] }],
    ["contact_form", { heading: "Write to us", intro: "We answer soon", success_message: "Thank you" }],
    ["call_to_action", { heading: "Visit us", text: "In Riga", button_label: "Way", button_link: link }],
  ].map(([type, fields]) => ({ type, fields }))
  const { entry } = await post(ENTRIES, { type: "page" })
  await post(`${ENTRIES}/${entry.id}`, {
    revision: 1,
    title: "About us",
    slug: "about-us",
    blocks,
    translations: { [DE]: { title: { value: "Über uns" } } },
  })
  await post(`${ENTRIES}/${entry.id}/publish`, { revision: 2 })
  return entry.id
}

test.beforeEach(async ({ get, post }) => {
  test.setTimeout(150_000)
  await setLocales(get, post, DE)
})
test.afterEach(async ({ get, post }) => {
  await setLocales(get, post)
})

test("the list of pages and its dialogs", async ({ page, post, makeChannel }) => {
  await makeChannel("Outlet")
  await openAdmin(page, "/storefront/pages")
  await check("no pages", page.getByRole("heading", { name: "No pages yet" }))

  const { entry } = await post(ENTRIES, { type: "page", title: "Home", slug: "home" })
  await post(`${ENTRIES}/${entry.id}/publish`, { revision: 1 })
  await post(ENTRIES, { type: "page", title: "Contact", slug: "contact" })
  await page.reload()
  await expect(page.getByRole("row")).toHaveCount(3)
  await check("pages", page.getByRole("link", { name: "Contact" }))

  const act = async (name: string) => {
    await page.getByRole("button", { name: "Actions for Home", exact: true }).click()
    await page.getByRole("menuitem", { name }).click()
  }
  await page.getByRole("button", { name: "Actions for Contact", exact: true }).click()
  await check("the menu of a page", menuItem(page, "Duplicate"))
  await page.keyboard.press("Escape")
  await page.getByRole("button", { name: "Add filter" }).click()
  await page.getByRole("menuitem", { name: "Status" }).click()
  await check("a filter", page.getByRole("button", { name: "Unpublished changes" }))
  await page.keyboard.press("Escape")
  await press(page, "Sort")
  await check("the ways to sort", page.getByRole("menuitemradio"))
  await page.keyboard.press("Escape")
  await act("Set as homepage")
  await page.getByRole("radio", { name: "Only some" }).click()
  await check("the homepage dialog", page.getByRole("dialog").getByRole("checkbox"))
  await page.keyboard.press("Escape")
  await act("Unpublish")
  await check("the question before an unpublish", prompt(page))
  await page.keyboard.press("Escape")
  await act("Delete")
  await check("the question before a delete", prompt(page))
  await page.keyboard.press("Escape")

  await page.setViewportSize(PHONE)
  const sections = page.getByRole("button", { name: /^Storefront section: / })
  await check("pages on a phone", sections)
  await sections.click()
  await check("the sections on a phone", dialog(page, "Storefront"))
})

test("a content type of the store", async ({ page, post, makeMenu }) => {
  await openAdmin(page, SHOPS)
  await check("no entries", page.getByRole("heading", { name: "No shop locations yet" }))
  const id = await makeShop(post, "Riga", {
    fields: { opened_on: "2020-03-15", hours: [{ fields: { days: "Mon" } }] },
    isLive: true,
  })
  await page.reload()
  await check("the entries", page.getByRole("link", { name: "Riga" }))
  await page.goto("/app/storefront/content/event")
  await check("no such type", page.getByRole("heading", { name: /^There is no such/ }))

  await page.goto(`/app${SHOPS}/${id}`)
  await editor(page).getByRole("group", { name: /^Opening hours/ })
    .getByRole("button", { name: "Mon", exact: true }).click()
  await check("an entry", field(page, "Days"))
  await tab(page, "Settings").click()
  await check("its settings", editor(page).getByRole("tabpanel", { name: "Settings" }))

  const menu = await makeMenu("Main", { items: [item("", `${SHOP}:${id}`)] })
  await page.goto(`/app/storefront/menus/${menu}`)
  await check("a link to an entry", page.getByText("Shop location", { exact: true }))
})

test("the lists of the blog", async ({ page, post }) => {
  await openAdmin(page, CATEGORIES)
  await check("no categories", page.getByRole("heading", { name: "No categories yet" }))
  const care = await makeCategory(post, "Care", {
    isLive: true,
    fields: { description: "Washing and mending" },
  })
  await makePost(post, "Washing linen", { fields: { categories: [care] } })
  await page.reload()
  await check("the categories", page.getByRole("link", { name: "1 post in Care" }))
  await page.goto(`/app${POSTS}?category_id=${care}`)
  await check("the posts", page.getByRole("link", { name: "Washing linen" }))

  await page.getByRole("link", { name: "Washing linen" }).click()
  await check("a post", button(page, "Remove Care"))
  await button(page, "Edit: Categories").click()
  // What is under the list is checked above, and here only half of it is to be seen.
  const open = { only: "[data-radix-popper-content-wrapper]" }
  await check(
    "the choice of categories",
    page.getByRole("searchbox", { name: "Search categories" }),
    open
  )
  await button(page, "Create a category").click()
  await check("a new category", page.getByRole("textbox", { name: "Name of the new category" }), open)
})

test("the editor", async ({ page, request, post, makeProducts }) => {
  const image = await storeImage(request, "loom.png", { alt: "A loom" })
  const [product] = await makeProducts("Linen shirt")
  const id = await makePage(post, { image, product })
  await openAdmin(page, `/storefront/pages/${id}`)
  await expect(progress(page)).toHaveText("Saved")
  await expect(
    editor(page).frameLocator("iframe").getByRole("heading", { name: "Linen" })
  ).toBeVisible()
  await check("the editor", toggle(page, "Hero: Linen"))

  for (const name of [
    "Hero: Linen",
    "Product grid: New",
    "Image with text: Our loom",
    "Rich text: Made by hand",
    "FAQ: Questions",
    "Contact form: Write to us",
    "Call to action: Visit us",
  ]) {
    await toggle(page, name).click()
    await check(name, button(page, `Close ${name}`))
  }
  await tab(page, "Settings").click()
  await check("Settings", editor(page).getByRole("tabpanel", { name: "Settings" }))
  await tab(page, "History").click()
  await check("History", versions(page).nth(1))
  await versions(page).nth(1).click()
  await check("a version", button(page, "Restore as draft"))
  await tab(page, "Content").click()

  await button(page, "Add block").click()
  const newBlock = dialog(page, "Add a block").getByRole("button", { name: "Hero" })
  await check("the drawer with blocks", newBlock)
  await newBlock.click()
  await button(page, "Add image: Image").last().click()
  await check("the image picker", picker(page).getByRole("list", { name: "Images" }))
  await picker(page).getByRole("button", { name: "Cancel" }).click()

  // The new Hero has no heading.
  await button(page, "Publish").click()
  await check("the summary before a publish", summary(page).getByRole("switch"))
  await summary(page).getByRole("button", { name: "Publish", exact: true }).click()
  await check(
    "a refused publish",
    editor(page).getByRole("region", { name: /^Fix \d+ things? to publish$/ })
  )

  await editor(page).getByRole("combobox", { name: "Language" }).click()
  const german = page.getByRole("option", { name: /^German/ })
  await check("the languages", german)
  await german.click()
  await expect(field(page, "Title")).toHaveValue("Über uns")
  await check("a language", button(page, "Next missing"))
  await tab(page, "Settings").click()
  await check(
    "the settings of a language",
    editor(page).getByRole("switch", { name: "Show this page in German" })
  )
})

test("what is scheduled", async ({ page, post, sql }) => {
  const make = async (title: string) =>
    (await post(ENTRIES, { type: "page", title, slug: "team" })).entry.id
  const id = await make("Team")
  await openAdmin(page, `/storefront/pages/${id}`)
  await button(page, "Publish").click()
  await summary(page).getByRole("radio", { name: /^At a chosen time/ }).click()
  await check("a chosen time", summary(page).getByRole("group", { name: "Goes live" }))
  await page.keyboard.press("Escape")

  await post(`${ENTRIES}/${id}/schedule`, { revision: 1, starts_at: inDays(17) })
  await post(`${ENTRIES}/${id}`, { revision: 1, title: "Our team", slug: "team" })
  await page.reload()
  await check("what waits", note(page, /^Goes live/))
  await button(page, "Change time").click()
  await check("another time", dialog(page, "Change time").getByRole("button", { name: "Remove" }))
  await page.keyboard.press("Escape")
  await tab(page, "History").click()
  await check("it in the history", page.locator(".sfs-version-scheduled"))

  const other = await make("Our people")
  await post(`${ENTRIES}/${other}/publish`, { revision: 1, ends_at: inDays(5) })
  await refuse(sql, id, {
    path: "slug",
    code: "slug_in_use",
    message: "",
    used_by: { id: other, title: "Our people", sales_channel_ids: null },
  })
  await page.goto(`/app/storefront/pages/${id}`)
  await check("what was refused", note(page, /^Not published/))
  await page.goto("/app/storefront/pages")
  await check("the list with times", page.locator(".sfs-wide").getByText(/^Goes offline/))
  await press(page, "Actions for Our people")
  await menuItem(page, "Unpublish").click()
  await prompt(page).getByRole("radio", { name: /^At a chosen time/ }).click()
  await check("an end", prompt(page).getByRole("group", { name: "Goes offline" }))
})

test("what opens over the editor's form", async ({
  page,
  request,
  post,
  makeProducts,
  makeCollection,
}) => {
  const image = await storeImage(request, "loom.png")
  const [product] = await makeProducts("Linen shirt")
  await makeCollection("Winter")
  const id = await makePage(post, { image, product })
  await openAdmin(page, `/storefront/pages/${id}`)
  await expect(progress(page)).toHaveText("Saved")

  await button(page, "Hero: Linen actions").click()
  await menuItem(page, "Show in languages").click()
  await check("the languages of a block", page.getByRole("menuitemcheckbox"))
  await page.keyboard.press("Escape")
  await expect(page.getByRole("menu")).toHaveCount(0)

  await toggle(page, "Rich text: Made by hand").click()
  await editor(page).getByRole("textbox", { name: "Text", exact: true }).click()
  await page.keyboard.press("ControlOrMeta+a")
  await button(page, "Link").click()
  await check("the link of a text", dialog(page, "Link").getByRole("textbox"))
  await page.keyboard.press("Escape")

  await toggle(page, "Product grid: New").click()
  await source(page, "A collection").click()
  await collectionField(page, "Choose a collection").click()
  await check("the collections", collections(page).getByRole("button", { name: "Winter" }))
  await page.keyboard.press("Escape")
  await toggle(page, "Product grid: New").click()

  await toggle(page, "Call to action: Visit us").click()
  await button(page, "Choose what it leads to: Button link").click()
  const link = dialog(page, /^(Choose a|Edit) link$/)
  await check("the drawer of a link", link.getByRole("combobox", { name: "Links to" }))
  await makePost(post, "Washing linen")
  await link.getByRole("combobox", { name: "Links to" }).click()
  await page.getByRole("option", { name: "Post", exact: true }).click()
  await link.getByRole("button", { name: startingWith("Washing linen") }).click()
  await check("a post in the drawer of a link", link.getByRole("button", { name: startingWith("Washing linen"), pressed: true }))
  await link.getByRole("button", { name: "Cancel" }).click()

  await field(page, "Title").fill("About our linen")
  await expect(progress(page)).toHaveText("Saved")
  await tab(page, "History").click()
  await versions(page).nth(1).click()
  await button(page, "Restore as draft").click()
  await check("the question before a restore", prompt(page))
  await prompt(page).getByRole("button", { name: "Cancel" }).click()
  await tab(page, "Content").click()

  const headers = await addUser(request, "Ben", "Ozols")
  const path = `${ENTRIES}/${id}`
  const { entry } = await answerOf(request.get(path, { headers }))
  await answerOf(
    request.post(path, {
      headers,
      data: { revision: entry.draft.revision, title: "Theirs", slug: "about-us" },
    })
  )
  await field(page, "Title").fill("Mine")
  await check("what someone else has saved", changesDialog(page))
})

test("the editor without a storefront, and on a phone", async ({ page, request, post, makeProducts }) => {
  const image = await storeImage(request, "loom.png")
  const [product] = await makeProducts("Linen shirt")
  const id = await makePage(post, { image, product })
  await setStorefronts(page)
  await openAdmin(page, `/storefront/pages/${id}`)
  await check("no preview", editor(page).getByRole("heading", { name: "No preview yet" }))
  await button(page, "How to set up the preview").click()
  await check("how to set up the preview", dialog(page, "Set up the preview").getByRole("listitem"))
  await page.keyboard.press("Escape")
  await page.setViewportSize(PHONE)
  await toggle(page, "Hero: Linen").click()
  await check("the editor on a phone", button(page, "Close Hero: Linen"))
})

test("products in the editor, and descriptions", async ({ page, post, get, makeProducts }) => {
  const { sales_channels } = await get("/admin/sales-channels")
  const [product] = await makeProducts({
    title: "Linen shirt",
    handle: "linen-shirt",
    description: "Plain",
    sales_channels: [{ id: sales_channels[0].id }],
  })
  const { entry } = await post(ENTRIES, { type: "page", title: "Shop", slug: "shop" })
  await post(`${ENTRIES}/${entry.id}`, {
    revision: 1,
    blocks: [{ type: "product_grid", fields: { products: [] } }],
  })
  await openAdmin(page, `/storefront/pages/${entry.id}`)
  await toggle(page, "Product grid").click()
  await button(page, "Choose products").click()
  await check("the product picker", productPicker(page).getByRole("checkbox"))

  await page.goto("/app/storefront/products")
  await check("product descriptions", page.getByRole("row").nth(1))
  await page.goto(`/app/products/${product}`)
  const section = page.getByRole("region", { name: "Storefront description", exact: true })
  const write = section.getByRole("button", { name: "Write description" })
  await check("a product without a description", write, OUR_SECTION)
  await write.click()
  await check(
    "a product's description",
    editor(page).getByRole("textbox", { name: "Description", exact: true })
  )
  await page.goto(`/app/products/${product}`)
  await check(
    "a product with a description",
    section.getByRole("link", { name: "Edit storefront description" }),
    OUR_SECTION
  )

  await page.goto("/app/storefront/products")
  await press(page, "Actions for Linen shirt")
  await menuItem(page, "Delete").click()
  await check("the question before a description is deleted", prompt(page))
})

test("the content of a collection and of a category", async ({ page, post, remove }) => {
  const { collection } = await post("/admin/collections", { title: "Summer" })
  const { product_category } = await post("/admin/product-categories", { name: "Light shirts" })
  await openAdmin(page, `/collections/${collection.id}`)
  await expect(page.getByRole("heading", { name: "Summer" })).toBeVisible()
  for (const [path, name] of [
    [`collections/${collection.id}`, "a collection"],
    [`categories/${product_category.id}`, "a category"],
  ]) {
    await page.goto(`/app/${path}`)
    const section = page.getByRole("region", { name: "Storefront content", exact: true })
    const add = section.getByRole("button", { name: "Add content" })
    await check(`${name} without content`, add, OUR_SECTION)
    await add.click()
    await check(
      `the content of ${name}`,
      editor(page).getByRole("textbox", { name: "Description", exact: true })
    )
    await page.goto(`/app/${path}`)
    await check(
      `${name} with content`,
      section.getByRole("link", { name: "Edit storefront content" }),
      OUR_SECTION
    )
    await section.getByRole("button", { name: /^Actions for/ }).click()
    await menuItem(page, "Delete").click()
    await check(`the question before ${name} loses its content`, prompt(page))
    await page.keyboard.press("Escape")
  }
  await remove(`/admin/collections/${collection.id}`)
  await remove(`/admin/product-categories/${product_category.id}`)
})

test("media", async ({ page, request }) => {
  await openAdmin(page, "/storefront/media")
  await check("no images", page.getByRole("heading", { name: "No images yet" }))
  const chooser = page.waitForEvent("filechooser")
  await page.getByRole("button", { name: "Upload", exact: true }).click()
  const upload = dialog(page, "Upload images")
  await (await chooser).setFiles([
    fileOf("towel.png"),
    { ...fileOf("notes.png"), buffer: Buffer.from("no image") },
  ])
  await expect(upload.getByRole("listitem")).toHaveCount(2)
  await expect(upload.getByRole("progressbar")).toHaveCount(0)
  await check("uploads", upload)

  const id = await storeImage(request, "loom.png")
  await page.goto("/app/storefront/media")
  await check("images", page.getByRole("list", { name: "Images" }))
  await page.goto(`/app/storefront/media/${id}`)
  const image = dialog(page, "loom.png")
  await check("an image", image.getByLabel("Alt text"))
  await image.getByRole("button", { name: "Delete", exact: true }).click()
  await check("the question before an image is deleted", prompt(page))
})

test("site settings", async ({ page, post, makeChannel }) => {
  const channel = await makeChannel("Outlet")
  await page.route("**/admin/content/version", (route) =>
    route.fulfill({
      json: {
        version: "0.3.0",
        newer_version: "0.4.0",
        checked_at: new Date().toISOString(),
      },
    })
  )
  await openAdmin(page, "/storefront/settings")
  await expect(page.getByText("0.4.0 is available")).toBeVisible()
  await press(page, "Add link")
  await check("site settings", page.getByRole("textbox", { name: "Site name" }))
  await press(page, "Add for a channel")
  await check(
    "settings for a channel",
    dialog(page, "Add settings for a channel").getByRole("combobox")
  )

  const { entry } = await post(ENTRIES, { type: "settings", sales_channel_id: channel })
  const named = (site_name: string) => ({ fields: { site_name } })
  await publishAgain(post, entry.id, 1, named("Linen"))
  await post(`${ENTRIES}/${entry.id}`, { revision: 2, ...named("Baltic Linen") })
  await page.goto(`/app/storefront/settings/${entry.id}`)
  await press(page, "Publish")
  await check("the summary of settings", summary(page).getByRole("switch"))
  await page.keyboard.press("Escape")
  await press(page, "History")
  await versions(page).nth(1).click()
  const history = dialog(page, "History")
  const restore = history.getByRole("button", { name: "Restore as draft" })
  await check("the history of settings", restore)
  await page.keyboard.press("Escape")
  await press(page, "More for these settings")
  await menuItem(page, /^Delete these settings/).click()
  await check("the question before settings are deleted", prompt(page))
})

test("menus", async ({ page, makeMenu }) => {
  await openAdmin(page, "/storefront/menus")
  await check("no menus", page.getByRole("button", { name: "Create menu" }))
  const menu = await makeMenu("Main menu", {
    items: [item("Shop"), item("Shirts", "/shirts", 1), item("About", "/about")],
    isLive: true,
  })
  await page.reload()
  await expect(page.getByRole("row")).toHaveCount(2)
  await check("menus", page.getByRole("link", { name: "Main menu" }))
  await press(page, "Create")
  await check("a new menu", page.getByRole("dialog").getByRole("textbox"))
  await page.goto(`/app/storefront/menus/${menu}`)
  await check("a menu", page.getByRole("list", { name: "Items" }))
  await press(page, "Edit About")
  await check("a menu's item", dialog(page, "Edit item").getByRole("combobox"))
  await page.keyboard.press("Escape")

  for (const [name, screen] of [
    ["Rename", prompt(page)],
    ["History", versions(page).nth(1)],
    ["Delete", prompt(page)],
  ] as const) {
    await press(page, "Menu actions")
    await menuItem(page, name).click()
    await check(`${name} in a menu`, screen)
    await page.keyboard.press("Escape")
  }
  await page.getByRole("combobox", { name: "Language" }).click()
  await page.getByRole("option", { name: /^German/ }).click()
  await check("a menu in a language", page.getByRole("region", { name: /^Translation into/ }))
  await press(page, "Edit About")
  await check("a menu's item in a language", dialog(page, "Edit item in German").getByRole("table"))
})

test("form messages", async ({ page, sql }) => {
  await openAdmin(page, "/storefront/messages")
  await check("no messages", page.getByRole("heading", { name: "No messages yet" }))
  await sql(
    `insert into storefront_studio_form_submission
       (id, entry_id, entry_type, block_id, entry_title, name, email, message)
     values ('sfmessage_1', 'sfentry_gone', 'page', 'sfcontact_gone', 'Contact us',
       'Ilze', 'ilze@example.com', 'Hello')`
  )
  await page.reload()
  await check("messages", page.getByRole("row").nth(1))
  await selectRow(page, "Ilze").click()
  await check("a selected message", bar(page))
  await bar(page).getByRole("button", { name: "Delete" }).click()
  await check("the question before messages are deleted", prompt(page))
  await page.goto("/app/storefront/messages/sfmessage_1")
  await check("a message", page.getByRole("dialog").getByText("Hello"))
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click()
  await check("the question before a message is deleted", prompt(page))
})

test("redirects", async ({ page, post }) => {
  await openAdmin(page, "/storefront/redirects")
  await check("no redirects", page.getByRole("heading", { name: "No redirects yet" }))
  const { entry } = await post(ENTRIES, { type: "page", title: "FAQ", slug: "faq" })
  await post(`${ENTRIES}/${entry.id}/publish`, { revision: 1 })
  for (const path of ["/faq", "/old"]) {
    await post("/admin/content/redirects", { path, url: "/contact" })
  }
  await page.reload()
  await check("redirects", page.getByRole("cell", { name: "Page is live here", exact: true }))
  await selectRow(page, "/old").click()
  await check("a selected redirect", bar(page))
  await selectRow(page, "/old").click()
  await page.getByRole("link", { name: "/faq" }).click()
  await check("a redirect that a page hides", page.getByText("A page is live at this address."))
  await page.getByRole("button", { name: "Delete redirect" }).click()
  await check("the question before a redirect is deleted", prompt(page))
  await page.goto("/app/storefront/redirects/create")
  await check("a new redirect", page.getByRole("dialog").getByRole("combobox"))
  await page.goto("/app/storefront/redirects/import")
  await check("the import of redirects", page.getByRole("button", { name: /^Choose a file/ }))
  await page.locator("input[type=file]").setInputFiles({
    name: "old.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("/a,/b\n/c,/c"),
  })
  await check("what a file would do", page.getByText("It leads to itself"))
})

test("for a role that may only read", async ({ page, request, post, makeProducts, makeMenu }) => {
  const image = await storeImage(request, "loom.png", { alt: "A loom" })
  const [product] = await makeProducts({ title: "Linen shirt" })
  const id = await makePage(post, { image, product })
  const menu = await makeMenu("Main menu", { items: [item("Shop"), item("Shirts", "/shirts", 1)] })
  await actAs(page, ["storefront_content:read", ...MEDUSAS])
  await openAdmin(page, "/storefront/pages")
  await page.getByRole("button", { name: /^Actions for/ }).click()
  await check("what it may not do with a page", menuItem(page, "Delete"))
  const readOnly = page.getByText("You can only read this.")
  await page.goto(`/app/storefront/pages/${id}`)
  await check("a page to read", readOnly)
  await page.goto(`/app/storefront/menus/${menu}`)
  await check("a menu to read", readOnly)
  await page.goto("/app/storefront/settings")
  await check("site settings to read", readOnly)
})

test("the example storefront", async ({ page, request, post, get, makeProducts, makeMenu }) => {
  const image = await storeImage(request, "loom.png", { alt: "A loom" })
  const { sales_channels } = await get("/admin/sales-channels")
  const [product] = await makeProducts({
    title: "Linen shirt",
    handle: "linen-shirt",
    description: "Plain",
    sales_channels: [{ id: sales_channels[0].id }],
  })
  await makePage(post, { image, product })
  await makeMenu("Main menu", {
    items: [item("Shop"), item("Shirts", "/shirts", 1), item("About", "/about")],
    isLive: true,
  })
  const storefront = process.env.BROWSER_TEST_STOREFRONT_URL!
  // It has one theme.
  for (const [path, status, heading] of [
    ["/about-us", 200, "Linen"],
    ["/products/linen-shirt", 200, "Linen shirt"],
    ["/nothing", 404, /./],
  ] as const) {
    const answer = await page.goto(`${storefront}${path}`)
    expect(answer!.status(), path).toBe(status)
    await check(path, page.getByRole("heading", { name: heading }), { themes: ["light"] })
  }
  await page.goto(`${storefront}/about-us`)
  await page.getByRole("button", { name: "Send" }).click()
  await check("a form with mistakes", page.locator("[aria-invalid=true]"), {
    themes: ["light"],
  })
})
