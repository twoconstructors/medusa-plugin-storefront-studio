import type { Page } from "@playwright/test"
import { expect, openAdmin, PHONE, test, titles } from "./test"

const PATH = "/storefront/pages"
const ENTRIES = "/admin/content/entries"
const OWN_ADDRESS = /\/app\/storefront\/pages\/sfentry_\w+$/

const editor = (page: Page) => page.getByRole("dialog")
const field = (page: Page, name: string) =>
  editor(page).getByRole("textbox", { name, exact: true })
const progress = (page: Page) => editor(page).getByRole("status")
const tab = (page: Page, name: string) =>
  editor(page).getByRole("tab", { name })
const close = (page: Page) =>
  editor(page).getByRole("button", { name: "Close" }).click()
const prompt = (page: Page) => page.getByRole("alertdialog")

/** The changes that the browser sends, by their path. */
function watchChanges(page: Page): string[] {
  const sent: string[] = []
  page.on("request", (request) => {
    const { pathname } = new URL(request.url())
    if (request.method() !== "GET" && pathname.startsWith(ENTRIES)) {
      sent.push(pathname)
    }
  })
  return sent
}

/** Holds each change back until it is let through, one by one. */
async function holdChanges(page: Page) {
  const waiting: (() => void)[] = []
  let count = 0
  await page.route(`**${ENTRIES}**`, async (route) => {
    if (route.request().method() === "POST") {
      count++
      await new Promise<void>((resolve) => waiting.push(resolve))
    }
    await route.continue()
  })
  return {
    /** How many were sent so far. */
    count: () => count,
    letOneThrough: async () => {
      await expect.poll(() => waiting.length).toBeGreaterThan(0)
      waiting.shift()!()
    },
  }
}

test("opening and closing a new page leaves none", async ({ page, get }) => {
  await openAdmin(page, PATH)
  const create = page.getByRole("link", { name: "Create", exact: true })

  await create.click()
  await expect(page).toHaveURL(`/app${PATH}/create`)
  await expect(page).toHaveTitle("Page editor - Medusa")
  await expect(field(page, "Title")).toBeFocused()
  await expect(progress(page)).toBeEmpty()
  await close(page)
  await expect(editor(page)).toBeHidden()
  await expect(page).toHaveURL(`/app${PATH}`)
  await expect(create).toBeFocused()

  // The empty list has a button of its own, which keeps the list's query too.
  await page.goto(`/app${PATH}?order=title`)
  await page.getByRole("link", { name: "Create page" }).click()
  await expect(page).toHaveURL(`/app${PATH}/create?order=title`)
  // What was undone is no page either.
  await field(page, "Title").pressSequentially("A")
  await page.keyboard.press("Backspace")
  await page.keyboard.press("Escape")
  await expect(editor(page)).toBeHidden()
  await expect(page).toHaveURL(`/app${PATH}?order=title`)
  await expect(create).toBeFocused()
  expect((await get(ENTRIES)).count).toBe(0)
})

test("a new page is stored at the first change and gets its address", async ({
  page,
  get,
}) => {
  await openAdmin(page, PATH)
  await page.getByRole("link", { name: "Create", exact: true }).click()

  await field(page, "Title").pressSequentially("About us")

  await expect(page).toHaveURL(OWN_ADDRESS)
  await expect(progress(page)).toHaveText("Saved")
  await expect(field(page, "Title")).toBeFocused()
  await expect(editor(page)).toContainText("Draft")
  const { entries } = await get(ENTRIES)
  expect(entries).toHaveLength(1)
  expect(entries[0].draft).toMatchObject({ title: "About us", slug: "about-us" })

  await page.reload()
  await expect(field(page, "Title")).toHaveValue("About us")

  // There is no step back to `create`.
  await page.goBack()
  await expect(page).toHaveURL(`/app${PATH}`)
  await expect(editor(page)).toBeHidden()
  await expect(titles(page)).toHaveText(["About us"])
})

test("nothing typed during a slow create or a slow save is lost", async ({
  page,
  get,
}) => {
  await openAdmin(page, `${PATH}/create`)
  const changes = await holdChanges(page)

  await field(page, "Title").pressSequentially("One")
  await expect.poll(changes.count).toBe(1)
  await expect(progress(page)).toHaveText("Saving…")
  await field(page, "Title").pressSequentially(" two")
  // Longer than the pause that starts a save.
  await page.waitForTimeout(1_000)
  expect(changes.count()).toBe(1)
  await changes.letOneThrough()

  // The save that follows is slow too.
  await expect(page).toHaveURL(OWN_ADDRESS)
  await expect.poll(changes.count).toBe(2)
  await field(page, "Title").pressSequentially(" three")
  await page.waitForTimeout(1_000)
  expect(changes.count()).toBe(2)
  await changes.letOneThrough()
  await changes.letOneThrough()

  await expect(progress(page)).toHaveText("Saved")
  await expect(field(page, "Title")).toHaveValue("One two three")
  expect(changes.count()).toBe(3)
  const { entries } = await get(ENTRIES)
  expect(entries).toHaveLength(1)
  expect(entries[0].draft).toMatchObject({
    title: "One two three",
    slug: "one-two-three",
  })
})

test("the address follows the title until it is changed by hand", async ({
  page,
  post,
}) => {
  await openAdmin(page, `${PATH}/create`)
  await field(page, "Title").fill("Über uns")
  await expect(field(page, "Address")).toHaveValue("uber-uns")
  await expect(progress(page)).toHaveText("Saved")

  // Also when it is opened again.
  await page.reload()
  await field(page, "Title").fill("Winter sale")
  await expect(field(page, "Address")).toHaveValue("winter-sale")

  await field(page, "Address").fill("sale")
  await field(page, "Title").fill("Summer sale")
  await expect(field(page, "Address")).toHaveValue("sale")
  await expect(progress(page)).toHaveText("Saved")
  await page.reload()
  await field(page, "Title").fill("Sale of the year")
  await expect(field(page, "Address")).toHaveValue("sale")

  // Nor when the page was ever published, also when it is offline again.
  const { entry } = await post(ENTRIES, {
    type: "page",
    title: "Contact",
    slug: "contact",
  })
  await post(`${ENTRIES}/${entry.id}/publish`, { revision: 1 })
  for (const status of ["Published", "Draft"]) {
    if (status === "Draft") {
      await post(`${ENTRIES}/${entry.id}/unpublish`, {})
    }
    await expect(progress(page)).toHaveText("Saved")
    await page.goto(`/app${PATH}/${entry.id}`)
    await expect(editor(page)).toContainText(status)
    await expect(field(page, "Address")).toBeHidden()
    await field(page, "Title").fill(`Contact ${status}`)
    await tab(page, "Settings").click()
    await expect(field(page, "Address")).toHaveValue("contact")
  }
})

test("an address that is refused does not stop the title from being saved", async ({
  page,
  post,
  get,
}) => {
  const { entry } = await post(ENTRIES, {
    type: "page",
    title: "About",
    slug: "about",
  })
  const draft = async () => (await get(`${ENTRIES}/${entry.id}`)).entry.draft
  await openAdmin(page, `${PATH}/${entry.id}`)

  await field(page, "Address").fill("About us!")
  await field(page, "Title").fill("About us")

  await expect(progress(page)).toHaveText("Not everything is saved")
  await expect(field(page, "Address")).toHaveValue("About us!")
  await expect(field(page, "Address")).toHaveAttribute("aria-invalid", "true")
  await expect(field(page, "Address")).toHaveAccessibleDescription(
    /^Use only lower-case letters/
  )
  await expect(field(page, "Title")).not.toHaveAttribute("aria-invalid")
  expect(await draft()).toMatchObject({ title: "About us", slug: "about" })

  // Closing asks, because the address would be lost.
  await page.keyboard.press("Escape")
  await expect(prompt(page)).toContainText("Leave without saving?")
  await prompt(page).getByRole("button", { name: "Keep editing" }).click()
  await expect(prompt(page)).toBeHidden()
  await expect(field(page, "Address")).toHaveValue("About us!")

  await field(page, "Address").fill("about-us")
  await expect(progress(page)).toHaveText("Saved")
  await expect(field(page, "Address")).not.toHaveAttribute("aria-invalid")
  expect(await draft()).toMatchObject({ title: "About us", slug: "about-us" })
})

test("every setting is there after a reload", async ({ page, post, get }) => {
  const { sales_channel: shop } = await post("/admin/sales-channels", {
    name: "Shop",
  })
  const { entry } = await post(ENTRIES, { type: "page", title: "About" })
  await openAdmin(page, `${PATH}/${entry.id}`)
  await tab(page, "Settings").click()
  const channel = (name: string) =>
    editor(page).getByRole("checkbox", { name, exact: true })
  const place = (name: string) => editor(page).getByRole("radio", { name })
  const hidden = editor(page).getByRole("switch", {
    name: "Hide from search engines",
  })

  await expect(place("All sales channels")).toBeChecked()
  await expect(editor(page)).not.toContainText("SEO image")
  await field(page, "Address").fill("about-us")
  await place("Only some sales channels").click()
  await channel("Shop").click()
  await field(page, "SEO title").fill("All about us")
  await field(page, "SEO description").fill("Since 1990.\nAnd still here.")
  await hidden.click()
  await expect(progress(page)).toHaveText("Saved")

  await page.reload()
  await tab(page, "Settings").click()
  await expect(field(page, "Address")).toHaveValue("about-us")
  await expect(place("Only some sales channels")).toBeChecked()
  await expect(channel("Shop")).toBeChecked()
  await expect(channel("Default Sales Channel")).not.toBeChecked()
  await expect(field(page, "SEO title")).toHaveValue("All about us")
  await expect(field(page, "SEO description")).toHaveValue(
    "Since 1990.\nAnd still here."
  )
  await expect(hidden).toBeChecked()
  const { draft } = (await get(`${ENTRIES}/${entry.id}`)).entry
  expect(draft).toMatchObject({
    slug: "about-us",
    sales_channel_ids: [shop.id],
    fields: {
      seo_title: "All about us",
      seo_description: "Since 1990.\nAnd still here.",
      hide_from_search: true,
    },
  })

  // And back to all of them.
  await place("All sales channels").click()
  await expect(channel("Shop")).toBeHidden()
  await expect(progress(page)).toHaveText("Saved")
  const { entry: changed } = await get(`${ENTRIES}/${entry.id}`)
  expect(changed.draft.sales_channel_ids).toBeNull()
})

test("with one sales channel, only a deleted one is left to take out", async ({
  page,
  post,
  sql,
  get,
}) => {
  const { sales_channel: old } = await post("/admin/sales-channels", {
    name: "Old",
  })
  const { entry: everywhere } = await post(ENTRIES, { type: "page" })
  const { entry } = await post(ENTRIES, {
    type: "page",
    title: "About",
    sales_channel_ids: [old.id],
  })
  await sql("delete from sales_channel where id = $1", [old.id])

  await openAdmin(page, `${PATH}/${everywhere.id}`)
  await tab(page, "Settings").click()
  await expect(field(page, "SEO title")).toBeVisible()
  await expect(editor(page).getByRole("radio")).toHaveCount(0)

  await page.goto(`/app${PATH}/${entry.id}`)
  await tab(page, "Settings").click()
  const deleted = editor(page).getByRole("checkbox", {
    name: "Deleted sales channel",
  })
  await expect(deleted).toBeChecked()
  await editor(page)
    .getByRole("checkbox", { name: "Default Sales Channel" })
    .click()
  await deleted.click()
  await expect(deleted).toBeHidden()
  await expect(progress(page)).toHaveText("Saved")
  const { draft } = (await get(`${ENTRIES}/${entry.id}`)).entry
  expect(draft.sales_channel_ids).toHaveLength(1)
  expect(draft.sales_channel_ids).not.toContain(old.id)
})

test("what the editor does not show stays as it is", async ({
  page,
  post,
  get,
}) => {
  const { entry } = await post(ENTRIES, {
    type: "page",
    title: "About",
    slug: "about",
    fields: { seo_title: "About", seo_image: "image_1" },
    translations: {
      "de-DE": {
        is_enabled: false,
        slug: "ueber",
        title: { value: "Über", original: "An older title" },
        fields: { seo_title: { value: "Über", original: "About" } },
      },
    },
    blocks: [
      {
        type: "hero",
        locales: ["original", "de-DE"],
        fields: { heading: "Hello", image: "image_2" },
        translations: {
          "de-DE": { heading: { value: "Hallo", original: "Hello" } },
        },
      },
      { type: "hero", fields: { heading: "Second" } },
    ],
  })
  await openAdmin(page, `${PATH}/${entry.id}`)

  await field(page, "Title").fill("About us")
  await expect(progress(page)).toHaveText("Saved")
  await tab(page, "Settings").click()
  await field(page, "SEO title").fill("About us")
  await expect(progress(page)).toHaveText("Saved")

  const { draft } = (await get(`${ENTRIES}/${entry.id}`)).entry
  expect(draft).toEqual({
    ...entry.draft,
    revision: 3,
    saved_at: expect.any(String),
    title: "About us",
    slug: "about-us",
    fields: { ...entry.draft.fields, seo_title: "About us" },
  })
  expect(draft.fields.seo_image).toBe("image_1")
})

test("closing right after typing saves first, and the list shows it", async ({
  page,
  post,
  get,
}) => {
  for (const title of ["Winter", "Summer", "Contact"]) {
    await post(ENTRIES, { type: "page", title })
  }
  const list = `${PATH}?q=er&order=title`
  await openAdmin(page, list)
  await expect(titles(page)).toHaveText(["Summer", "Winter"])

  await page.getByRole("link", { name: "Winter" }).click()
  await field(page, "Title").fill("Autumn, no longer winter")
  await close(page)

  await expect(editor(page)).toBeHidden()
  await expect(page).toHaveURL(`/app${list}`)
  await expect(titles(page)).toHaveText(["Autumn, no longer winter", "Summer"])
  await expect(titles(page).first()).toBeFocused()

  // From the row's menu, a new page, and with the browser's own button.
  const actions = page.getByRole("button", { name: "Actions for Summer" })
  await actions.click()
  await page.getByRole("menuitem", { name: "Edit" }).click()
  await expect(field(page, "Title")).toHaveValue("Summer")
  await page.keyboard.press("Escape")
  await expect(actions).toBeFocused()

  await page.getByRole("link", { name: "Create", exact: true }).click()
  await field(page, "Title").fill("Spring is over")
  await page.goBack()
  await expect(editor(page)).toBeHidden()
  await expect(page).toHaveURL(`/app${list}`)
  await expect(titles(page)).toHaveText([
    "Autumn, no longer winter",
    "Spring is over",
    "Summer",
  ])
  expect((await get(ENTRIES)).count).toBe(4)
})

test("when a save fails, closing and leaving the tab ask first", async ({
  page,
  post,
  get,
  context,
}) => {
  const { entry } = await post(ENTRIES, { type: "page", title: "About" })
  await openAdmin(page, `${PATH}/${entry.id}`)
  await expect(field(page, "Title")).toHaveValue("About")
  await context.setOffline(true)

  await field(page, "Title").fill("About us")

  await expect(progress(page)).toHaveText("Not saved")
  await expect(editor(page).getByRole("alert")).toContainText(
    "Your changes are not saved. Check your connection and try again."
  )
  const asked = page.waitForEvent("dialog")
  await page.close({ runBeforeUnload: true })
  const question = await asked
  expect(question.type()).toBe("beforeunload")
  await question.dismiss()

  await close(page)
  await expect(prompt(page)).toContainText(
    "Your last changes are not saved and will be lost."
  )
  await prompt(page).getByRole("button", { name: "Keep editing" }).click()
  await expect(field(page, "Title")).toHaveValue("About us")

  await context.setOffline(false)
  await editor(page).getByRole("button", { name: "Try again" }).click()
  await expect(progress(page)).toHaveText("Saved")
  await expect(editor(page).getByRole("alert")).toBeHidden()

  // Leaving anyway loses the last change, and only that.
  await context.setOffline(true)
  await field(page, "Title").fill("Something else")
  await close(page)
  await prompt(page)
    .getByRole("button", { name: "Leave without saving" })
    .click()
  await context.setOffline(false)
  await expect(editor(page)).toBeHidden()
  await expect(page).toHaveURL(`/app${PATH}`)
  const { draft } = (await get(`${ENTRIES}/${entry.id}`)).entry
  expect(draft.title).toBe("About us")
})

test("leaving the tab right after typing saves while the browser asks", async ({
  page,
  post,
  get,
}) => {
  const { entry } = await post(ENTRIES, { type: "page", title: "About" })
  await openAdmin(page, `${PATH}/${entry.id}`)
  await expect(field(page, "Title")).toHaveValue("About")
  const sent = watchChanges(page)

  const asked = page.waitForEvent("dialog")
  await field(page, "Title").fill("About us")
  await page.close({ runBeforeUnload: true })
  const question = await asked
  expect(question.type()).toBe("beforeunload")

  // The page stands still while the question is open, and so does the pause in
  // typing. What is stored now was sent when the tab was about to close.
  await expect
    .poll(async () => (await get(`${ENTRIES}/${entry.id}`)).entry.draft.title)
    .toBe("About us")

  await question.dismiss()
  await expect(progress(page)).toHaveText("Saved")
  expect(sent).toHaveLength(1)
})

test("what someone else saved is not overwritten", async ({
  page,
  post,
  get,
}) => {
  const { entry } = await post(ENTRIES, { type: "page", title: "About" })
  await openAdmin(page, `${PATH}/${entry.id}`)
  await expect(field(page, "Title")).toHaveValue("About")
  await post(`${ENTRIES}/${entry.id}`, { revision: 1, title: "Theirs" })

  await field(page, "Title").fill("Mine")

  await expect(editor(page).getByRole("alert")).toContainText(
    "Someone else saved this page after you opened it."
  )
  await expect(
    editor(page).getByRole("button", { name: "Try again" })
  ).toBeHidden()
  await expect(field(page, "Title")).toHaveValue("Mine")
  const { draft } = (await get(`${ENTRIES}/${entry.id}`)).entry
  expect(draft.title).toBe("Theirs")
})

test("nothing is saved when nothing was changed", async ({ page, post }) => {
  const { entry } = await post(ENTRIES, { type: "page", title: "About" })
  const sent = watchChanges(page)
  await openAdmin(page, `${PATH}/${entry.id}`)

  await field(page, "Title").fill("About us")
  await field(page, "Title").fill("About")
  await tab(page, "Settings").click()
  await close(page)

  await expect(editor(page)).toBeHidden()
  expect(sent).toEqual([])
})

test("a page that fails to load can be loaded again", async ({
  page,
  post,
}) => {
  const { entry } = await post(ENTRIES, { type: "page", title: "About" })
  const one = `**${ENTRIES}/${entry.id}`
  await page.route(one, (route) => route.fulfill({ status: 500, json: {} }))
  await openAdmin(page, `${PATH}/${entry.id}`)

  await expect(editor(page).getByRole("alert")).toContainText(
    "The page could not be loaded"
  )
  await expect(field(page, "Title")).toBeHidden()
  await page.unroute(one)
  await editor(page).getByRole("button", { name: "Try again" }).click()
  await expect(field(page, "Title")).toHaveValue("About")
})

test("a page that does not exist says so", async ({ page }) => {
  await openAdmin(page, `${PATH}/sfentry_gone`)

  await expect(editor(page).getByRole("alert")).toContainText(
    "This page doesn’t exist"
  )
  await editor(page).getByRole("button", { name: "Show all pages" }).click()
  await expect(editor(page)).toBeHidden()
  await expect(page).toHaveURL(`/app${PATH}`)
})

test("on a phone, the editor fits the screen", async ({ page, post }) => {
  await post("/admin/sales-channels", { name: "Shop" })
  const { entry } = await post(ENTRIES, {
    type: "page",
    title: "A title that is much too long for the width of any phone",
    slug: "long",
  })
  await post(`${ENTRIES}/${entry.id}/publish`, { revision: 1 })
  await page.setViewportSize(PHONE)
  await openAdmin(page, `${PATH}/${entry.id}`)

  await tab(page, "Settings").click()
  await field(page, "SEO title").fill("Long")
  await expect(progress(page)).toHaveText("Saved")
  await expect(editor(page)).toContainText("Unpublished changes")

  const parts = [
    editor(page),
    progress(page),
    editor(page).getByText("Unpublished changes"),
    field(page, "Address"),
    field(page, "SEO description"),
    editor(page).getByRole("radio", { name: "Only some sales channels" }),
  ]
  for (const part of parts) {
    const box = (await part.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width)
  }
  // The status is below the title, and the state beside both.
  const status = (await parts[2].boundingBox())!
  const state = (await parts[1].boundingBox())!
  expect(status.x + status.width).toBeLessThanOrEqual(state.x)
  const isScrolledSideways = await editor(page).evaluate((element) =>
    [element, ...element.querySelectorAll(".sfs-editor-body")].some(
      ({ scrollWidth, clientWidth }) => scrollWidth > clientWidth
    )
  )
  expect(isScrolledSideways).toBe(false)
})
