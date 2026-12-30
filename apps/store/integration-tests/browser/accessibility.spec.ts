/**
 * Every screen of the plugin, and the example storefront, against the rules of
 * WCAG 2.2 AA that a program can check, in the light and in the dark theme. How
 * they work with the keyboard is in the tests of each screen.
 */
import AxeBuilder from "@axe-core/playwright"
import type { Page } from "@playwright/test"
import {
  button,
  editor,
  ENTRIES,
  field,
  progress,
  prompt,
  richText,
  summary,
  tab,
  toggle,
} from "./editor"
import { fileOf, picker, storeImage } from "./images"
import { item, test } from "./menus"
import { productPicker } from "./products"
import { expect, openAdmin, setLocales } from "./test"

const DE = "de-DE"
const RULES = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]
/** Medusa's own menu and top bar, and all that is behind a dialog. */
const MEDUSAS_OWN = [
  // The picture in its field for a search.
  ".pointer-events-none[role=img]",
  "aside",
  ".grid-cols-2.border-b:has(ol)",
  "[data-aria-hidden=true]",
]
/** The rest of a product's page is Medusa's. */
const OUR_SECTION = { only: "section:has(> .sfs-product-section-header)" }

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

/** All that is wrong is told at the end, and not only the first of it. */
const check = async (
  page: Page,
  screen: string,
  options: Parameters<typeof problemsIn>[1] = {}
) => expect.soft(await problemsIn(page, options), screen).toEqual([])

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
  await expect(page.getByRole("heading", { name: "No pages yet" })).toBeVisible()
  await check(page, "no pages")

  const { entry } = await post(ENTRIES, { type: "page", title: "Home", slug: "home" })
  await post(`${ENTRIES}/${entry.id}/publish`, { revision: 1 })
  await post(ENTRIES, { type: "page", title: "Contact", slug: "contact" })
  await page.reload()
  await expect(page.getByRole("row")).toHaveCount(3)
  await check(page, "pages")

  const act = async (name: string) => {
    await page.getByRole("button", { name: "Actions for Home", exact: true }).click()
    await page.getByRole("menuitem", { name }).click()
  }
  await page.getByRole("button", { name: "Actions for Contact", exact: true }).click()
  await check(page, "the menu of a page")
  await page.keyboard.press("Escape")
  await page.getByRole("button", { name: "Add filter" }).click()
  await page.getByRole("menuitem", { name: "Status" }).click()
  await check(page, "a filter")
  await page.keyboard.press("Escape")
  await act("Set as homepage")
  await expect(page.getByRole("dialog").getByRole("radio").first()).toBeVisible()
  await page.getByRole("radio", { name: "Only some" }).click()
  await check(page, "the homepage dialog")
  await page.keyboard.press("Escape")
  await act("Delete")
  await check(page, "the question before a delete")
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
  await check(page, "the editor")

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
    await check(page, name)
  }
  await tab(page, "Settings").click()
  await check(page, "Settings")
  await tab(page, "History").click()
  await expect(
    editor(page).getByRole("tabpanel", { name: "History" }).locator("li")
  ).toHaveCount(2)
  await check(page, "History")
  await tab(page, "Content").click()

  await button(page, "Add block").click()
  await check(page, "the drawer with blocks")
  await page.getByRole("dialog", { name: "Add a block" }).getByRole("button", { name: "Hero" }).click()
  await button(page, "Add image: Image").last().click()
  await expect(picker(page).getByRole("list", { name: "Images" })).toBeVisible()
  await check(page, "the image picker")
  await picker(page).getByRole("button", { name: "Cancel" }).click()

  // The new Hero has no heading.
  await button(page, "Publish").click()
  await expect(summary(page)).toBeVisible()
  await check(page, "the summary before a publish")
  await summary(page).getByRole("button", { name: "Publish", exact: true }).click()
  await expect(
    editor(page).getByRole("region", { name: /^Fix \d+ things? to publish$/ })
  ).toBeVisible()
  await check(page, "a refused publish")

  await editor(page).getByRole("combobox", { name: "Language" }).click()
  await check(page, "the languages")
  await page.getByRole("option", { name: /^German/ }).click()
  await expect(field(page, "Title")).toHaveValue("Über uns")
  await check(page, "a language")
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
  await expect(productPicker(page).getByRole("checkbox").first()).toBeVisible()
  await check(page, "the product picker")

  await page.goto("/app/storefront/products")
  await expect(page.getByRole("row").nth(1)).toBeVisible()
  await check(page, "product descriptions")
  await page.goto(`/app/products/${product}`)
  const section = page.getByRole("region", { name: "Storefront description", exact: true })
  await expect(section.getByRole("button", { name: "Write description" })).toBeVisible()
  await check(page, "a product without a description", OUR_SECTION)
  await section.getByRole("button", { name: "Write description" }).click()
  await expect(editor(page).getByRole("textbox", { name: "Description", exact: true })).toBeVisible()
  await check(page, "a product's description")
  await page.goto(`/app/products/${product}`)
  await expect(section.getByRole("link", { name: "Edit storefront description" })).toBeVisible()
  await check(page, "a product with a description", OUR_SECTION)
})

test("media", async ({ page, request }) => {
  await openAdmin(page, "/storefront/media")
  await expect(page.getByRole("heading", { name: "No images yet" })).toBeVisible()
  await check(page, "no images")
  const chooser = page.waitForEvent("filechooser")
  await page.getByRole("button", { name: "Upload", exact: true }).click()
  const upload = page.getByRole("dialog", { name: "Upload images" })
  await (await chooser).setFiles([
    fileOf("towel.png"),
    { ...fileOf("notes.png"), buffer: Buffer.from("no image") },
  ])
  await expect(upload.getByRole("listitem")).toHaveCount(2)
  await expect(upload.getByRole("progressbar")).toHaveCount(0)
  await check(page, "uploads")

  const id = await storeImage(request, "loom.png")
  await page.goto("/app/storefront/media")
  await expect(page.getByRole("list", { name: "Images" })).toBeVisible()
  await check(page, "images")
  await page.goto(`/app/storefront/media/${id}`)
  await expect(page.getByRole("dialog", { name: "loom.png" }).getByLabel("Alt text")).toBeVisible()
  await check(page, "an image")
})

test("site settings, menus and form messages", async ({ page, sql, makeChannel, makeMenu }) => {
  await makeChannel("Outlet")
  await openAdmin(page, "/storefront/settings")
  await expect(page.locator(".sfs-settings")).toBeVisible()
  await page.getByRole("button", { name: "Add link" }).click()
  await check(page, "site settings")
  await page.getByRole("button", { name: "Add for a channel" }).click()
  await check(page, "settings for a channel")

  await page.goto("/app/storefront/menus")
  await expect(page.getByRole("button", { name: "Create menu" })).toBeVisible()
  await check(page, "no menus")
  const menu = await makeMenu("Main menu", {
    items: [item("Shop"), item("Shirts", "/shirts", 1), item("About", "/about")],
    isLive: true,
  })
  await page.reload()
  await expect(page.getByRole("row")).toHaveCount(2)
  await check(page, "menus")
  await page.getByRole("button", { name: "Create", exact: true }).click()
  await check(page, "a new menu")
  await page.goto(`/app/storefront/menus/${menu}`)
  await expect(page.getByRole("list", { name: "Items" })).toBeVisible()
  await check(page, "a menu")
  await page.getByRole("button", { name: "Edit About" }).click()
  await check(page, "a menu's item")

  await page.goto("/app/storefront/messages")
  await expect(page.getByRole("heading", { name: "No messages yet" })).toBeVisible()
  await check(page, "no messages")
  await sql(
    `insert into storefront_studio_form_submission
       (id, entry_id, entry_type, block_id, entry_title, name, email, message)
     values ('sfmessage_1', 'sfentry_gone', 'page', 'sfcontact_gone', 'Contact us',
       'Ilze', 'ilze@example.com', 'Hello')`
  )
  await page.reload()
  await expect(page.getByRole("row")).toHaveCount(2)
  await check(page, "messages")
  await page.goto("/app/storefront/messages/sfmessage_1")
  await expect(page.getByRole("dialog")).toBeVisible()
  await check(page, "a message")
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click()
  await expect(prompt(page)).toBeVisible()
  await check(page, "the question before a message is deleted")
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
  for (const path of ["/about-us", "/products/linen-shirt", "/nothing"]) {
    await page.goto(`${storefront}${path}`)
    await check(page, path, { themes: ["light"] })
  }
  await page.goto(`${storefront}/about-us`)
  await page.getByRole("button", { name: "Send" }).click()
  await expect(page.locator("[aria-invalid=true]").first()).toBeVisible()
  await check(page, "a form with mistakes", { themes: ["light"] })
})
