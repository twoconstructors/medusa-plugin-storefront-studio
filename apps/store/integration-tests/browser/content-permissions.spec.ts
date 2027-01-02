/** What the admin shows to a user whose role may do only a part of it with content. */
import { mergeTests, type Page } from "@playwright/test"
import { hero } from "./preview"
import {
  button,
  editor,
  ENTRIES,
  field,
  richText,
  richTextBox,
  tab,
  toggle,
  watchChanges,
} from "./editor"
import { altField, imageCard, pickerButton, storeImage, tile } from "./images"
import { item, test as menusTest } from "./menus"
import { test as recordsTest } from "./records"
import { ALL_OF_CONTENT, actAs, MEDUSAS } from "./roles"
import { form } from "./settings"
import { inDays, note } from "./schedules"
import { expect, openAdmin } from "./test"

const test = mergeTests(menusTest, recordsTest)

const READ = "storefront_content:read"
const CREATE = "storefront_content:create"
const UPDATE = "storefront_content:update"

const mayNot = (what: string, permission: string) =>
  `Your role in Medusa may not ${what} content. It needs the permission ${permission}.`
const ourMenu = (page: Page) =>
  page.getByRole("navigation", { name: "Storefront", exact: true })
const sections = (page: Page) => ourMenu(page).getByRole("link")
const denied = (page: Page) => page.getByRole("heading", { name: "Access denied" })
const off = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true })
const menuItem = (page: Page, name: string) =>
  page.getByRole("menuitem", { name })

/** A page that is live, with a text that says more than its heading. */
const makePage = async (
  post: (path: string, body: object) => Promise<any>,
  title = "About us"
): Promise<string> => {
  const { entry } = await post(ENTRIES, {
    type: "page",
    title,
    slug: "about-us",
    blocks: [
      hero("Linen from Riga"),
      { type: "rich_text", fields: { content: richText("Since 1998") } },
    ],
  })
  await post(`${ENTRIES}/${entry.id}/publish`, { revision: 1 })
  return entry.id
}

test("a role without the permission cannot open content", async ({
  page,
  makeSummer,
}) => {
  const id = await makeSummer("category")
  await actAs(page, MEDUSAS)
  await openAdmin(page, "/storefront/pages")
  await expect(denied(page)).toBeVisible()
  await expect(page.getByText(READ)).toBeVisible()
  for (const path of ["menus", "redirects", "posts", "categories", "products", "settings", "pages/create"]) {
    await page.goto(`/app/storefront/${path}`)
    await expect(denied(page), path).toBeVisible()
  }

  // Images and messages are not content, and the way in leads there.
  await page.goto("/app/storefront")
  await expect(page).toHaveURL(/\/app\/storefront\/media$/)
  await expect(sections(page)).toHaveText(["Media", "Form messages"])
  await expect(page.getByText("No images yet")).toBeVisible()

  await page.goto(`/app/categories/${id}`)
  await expect(page.getByRole("heading", { name: "Summer" })).toBeVisible()
  await expect(
    page.getByRole("region", { name: "Storefront content" })
  ).toHaveCount(0)
})

test("a role for messages alone has them, and a role for nothing is told so", async ({
  page,
}) => {
  await actAs(page, ["customer:read"])
  await openAdmin(page, "/storefront")
  await expect(page).toHaveURL(/\/app\/storefront\/messages$/)
  await expect(sections(page)).toHaveText(["Form messages"])

  await page.unrouteAll()
  await actAs(page, ["order:read"])
  await page.goto("/app/storefront")
  await expect(page.getByText(/permission/i).first()).toBeVisible()
  await expect(page).toHaveURL(/\/app\/storefront$/)
})

test("a role that may only read sees the lists, and why it can do no more", async ({
  page,
  post,
  makeMenu,
}) => {
  await makePage(post)
  await makeMenu("Main menu", { items: [item("Shop")] })
  await post("/admin/content/redirects", { path: "/old", url: "/new" })
  await actAs(page, [READ, ...MEDUSAS])
  await openAdmin(page, "/storefront/pages")

  await expect(off(page, "Create")).toHaveAttribute("aria-disabled", "true")
  await expect(off(page, "Create")).toHaveAccessibleDescription(
    mayNot("create", CREATE)
  )
  await off(page, "Create").click({ force: true })
  await expect(page).toHaveURL(/\/storefront\/pages$/)
  await page.getByRole("button", { name: "Actions for About us" }).click()
  await expect(menuItem(page, "Edit")).toBeEnabled()
  for (const [name, text] of [
    ["Duplicate", mayNot("create", CREATE)],
    ["homepage", mayNot("change", UPDATE)],
    ["Unpublish", mayNot("change", UPDATE)],
    ["Delete", mayNot("delete", "storefront_content:delete")],
  ]) {
    await expect(menuItem(page, name!), name).toBeDisabled()
    await expect(menuItem(page, name!), name).toContainText(text!)
  }

  await page.goto("/app/storefront/menus")
  await expect(off(page, "Create")).toHaveAttribute("aria-disabled", "true")
  await page.getByRole("button", { name: "Actions for Main menu" }).click()
  await expect(menuItem(page, "Delete")).toBeDisabled()

  await page.goto("/app/storefront/redirects")
  await expect(off(page, "Import")).toHaveAttribute("aria-disabled", "true")
  // Without checkboxes, which are there only to delete several.
  await expect(page.getByRole("link", { name: "/old" })).toBeVisible()
  await expect(page.getByRole("checkbox")).toHaveCount(0)
  await page.getByRole("link", { name: "/old" }).click()
  const drawer = page.getByRole("dialog")
  await expect(drawer.getByRole("textbox").first()).toBeDisabled()
  for (const name of ["Save", "Delete redirect"]) {
    await expect(
      drawer.getByRole("button", { name, exact: true }),
      name
    ).toHaveAttribute("aria-disabled", "true")
  }
})

test("images, messages and products ask for Medusa's own permissions", async ({
  page,
  request,
  sql,
}) => {
  const id = await storeImage(request, "linen.png", { alt: "Linen" })
  await sql(
    `insert into storefront_studio_form_submission
       (id, entry_id, entry_type, block_id, entry_title, name, email, message)
     values ('sfmessage_1', 'sfentry_gone', 'page', 'sfcontact_gone', 'Contact',
       'Anna Ozola', 'anna@example.com', 'Hello')`
  )
  await actAs(page, ALL_OF_CONTENT)
  await openAdmin(page, "/storefront/media")
  await expect(denied(page)).toBeVisible()
  for (const [path, permission] of [
    ["media", "file:read"],
    [`media/${id}`, "file:read"],
    ["messages", "customer:read"],
    ["messages/sfmessage_1", "customer:read"],
    ["products", "product:read"],
  ] as const) {
    await page.goto(`/app/storefront/${path}`)
    await expect(denied(page), path).toBeVisible()
    await expect(page.getByText(permission), path).toBeVisible()
  }

  // May be seen, and no more.
  await page.unrouteAll()
  await actAs(page, [...ALL_OF_CONTENT, ...MEDUSAS])
  const changes = watchChanges(page)
  await page.goto("/app/storefront/media")
  await expect(off(page, "Upload")).toHaveAccessibleDescription(
    "Your role in Medusa may not upload files. It needs the permission file:create."
  )
  await off(page, "Upload").click({ force: true })
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await page.getByRole("link", { name: /linen\.png/ }).click()
  const drawer = page.getByRole("dialog")
  await expect(drawer.getByLabel("Alt text")).toHaveValue("Linen")
  await expect(drawer.getByLabel("Alt text")).not.toBeEditable()
  for (const [name, text] of [
    ["Save", "may not change files. It needs the permission file:update."],
    ["Delete", "may not delete files. It needs the permission file:delete."],
  ]) {
    const action = drawer.getByRole("button", { name, exact: true })
    await expect(action, name).toHaveAttribute("aria-disabled", "true")
    await expect(action, name).toHaveAccessibleDescription(
      `Your role in Medusa ${text}`
    )
  }

  await page.goto("/app/storefront/messages")
  await expect(page.getByRole("checkbox")).toHaveCount(0)
  await page.getByRole("link", { name: "Anna Ozola" }).click()
  await expect(
    page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true })
  ).toHaveAccessibleDescription(/It needs the permission customer:delete\.$/)
  expect(changes).toEqual([])
})

test("in the editor, a role that may not upload still chooses an image", async ({
  page,
  post,
  request,
}) => {
  await storeImage(request, "linen.png", { alt: "Linen" })
  const id = await makePage(post)
  await actAs(page, [...ALL_OF_CONTENT, ...MEDUSAS])
  await openAdmin(page, `/storefront/pages/${id}`)
  await toggle(page, "Hero: Linen from Riga").click()
  await button(page, "Add image: Image").click()
  await expect(pickerButton(page, "Upload")).toHaveAttribute("aria-disabled", "true")
  await tile(page, "linen.png").click()
  await expect(altField(page)).not.toBeEditable()
  await pickerButton(page, "Use image").click()
  await expect(imageCard(page, "Image")).toContainText("linen.png")
})

test("a role that may only read sees all of a page, and changes nothing", async ({
  page,
  post,
  setLanguages,
}) => {
  await setLanguages("de-DE")
  const id = await makePage(post)
  await actAs(page, [READ, ...MEDUSAS])
  const changes = watchChanges(page)
  await openAdmin(page, `/storefront/pages/${id}`)

  await expect(editor(page)).toContainText(
    `You can only read this. ${mayNot("change", UPDATE)}`
  )
  await expect(field(page, "Title")).toBeDisabled()
  await expect(field(page, "Title")).toHaveValue("About us")
  // The blocks are open, because the buttons that open them are off.
  await expect(field(page, "Heading")).toHaveValue("Linen from Riga")
  await expect(field(page, "Heading")).toBeDisabled()
  await expect(richTextBox(page)).toHaveText("Since 1998")
  await expect(richTextBox(page)).toHaveAttribute("contenteditable", "false")
  await expect(richTextBox(page)).toHaveAttribute("aria-readonly", "true")
  await expect(
    editor(page).getByRole("button", { name: "Publish", exact: true })
  ).toHaveAccessibleDescription("Your role in Medusa may not change content.")
  await tab(page, "Settings").click()
  await expect(field(page, "English")).toBeDisabled()

  // A version can be looked at, and not restored.
  await tab(page, "History").click()
  await editor(page).locator("button.sfs-version-row").nth(1).click()
  await expect(
    editor(page).getByRole("button", { name: "Restore as draft" })
  ).toHaveAttribute("aria-disabled", "true")
  expect(changes.filter((change) => !change.includes("preview-token"))).toEqual([])
})

test("menus, settings and schedules are switched off as well", async ({
  page,
  post,
  makeMenu,
}) => {
  const menu = await makeMenu("Main menu", { items: [item("Shop"), item("About")] })
  await actAs(page, [READ, ...MEDUSAS])
  await openAdmin(page, `/storefront/menus/${menu}`)
  await expect(page.getByText("You can only read this.")).toBeVisible()
  await expect(page.getByRole("button", { name: "Add item" })).toBeDisabled()
  await expect(page.getByRole("button", { name: /^Move Shop|Drag Shop/ })).toBeDisabled()

  await page.goto("/app/storefront/settings")
  // Nothing is stored yet, so the first change would create them.
  await expect(form(page)).toContainText(mayNot("create", CREATE))
  await expect(form(page).getByRole("textbox").first()).toBeDisabled()

  const id = await makePage(post)
  await post(`${ENTRIES}/${id}`, { revision: 1, title: "About", slug: "about-us" })
  await post(`${ENTRIES}/${id}/schedule`, {
    revision: 2,
    starts_at: inDays(2).toISOString(),
  })
  await page.goto(`/app/storefront/pages/${id}`)
  await expect(
    note(page, /go live/).getByRole("button", { name: "Change time" })
  ).toBeDisabled()
})

test("a role that may create and change does both, and cannot delete", async ({
  page,
  post,
}) => {
  await makePage(post)
  await actAs(page, [READ, CREATE, UPDATE, ...MEDUSAS])
  await openAdmin(page, "/storefront/pages")
  await page.getByRole("button", { name: "Actions for About us" }).click()
  await expect(menuItem(page, "Delete")).toBeDisabled()
  await expect(menuItem(page, "Unpublish")).toBeEnabled()
  await page.keyboard.press("Escape")

  await page.getByRole("link", { name: "Create", exact: true }).click()
  await field(page, "Title").fill("Contact")
  await expect(editor(page).getByText("You can only read this.")).toHaveCount(0)
  await expect(editor(page).getByRole("status").first()).toContainText("Saved")
})

test("a role with every permission sees what a store without roles shows", async ({
  page,
  post,
}) => {
  await makePage(post)
  await actAs(page, [...ALL_OF_CONTENT, ...MEDUSAS])
  await openAdmin(page, "/storefront")
  await expect(page).toHaveURL(/\/storefront\/pages$/)
  // Nine of the plugin, and the type that this store adds.
  await expect(sections(page)).toHaveCount(10)
  await page.getByRole("button", { name: "Actions for About us" }).click()
  for (const name of ["Duplicate", "homepage", "Unpublish", "Delete"]) {
    await expect(menuItem(page, name), name).toBeEnabled()
  }
})

test("a refusal by the server is told in our words", async ({ page, post }) => {
  const id = await makePage(post)
  // The role lost its permission after the admin had asked for it.
  await page.route(`**${ENTRIES}/${id}/duplicate`, (route) =>
    route.fulfill({
      status: 403,
      json: { type: "forbidden", message: `Required policies: ${CREATE}` },
    })
  )
  await openAdmin(page, "/storefront/pages")
  await page.getByRole("button", { name: "Actions for About us" }).click()
  await menuItem(page, "Duplicate").click()
  await expect(
    page.getByText("Your role in Medusa may not do this. Ask whoever manages the roles.")
  ).toBeVisible()
})
