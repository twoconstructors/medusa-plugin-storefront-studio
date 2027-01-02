import {
  close,
  editor,
  ENTRIES,
  expectExamples,
  field,
  holdChanges,
  OWN_ADDRESS,
  PATH,
  progress,
  prompt,
  tab,
  watchChanges,
} from "./editor"
import { expect, openAdmin, PHONE, test, titles } from "./test"

test("opening and closing a new page leaves none", async ({ page, get }) => {
  await openAdmin(page, PATH)
  const create = page.getByRole("link", { name: "Create page" })

  await create.click()
  await expect(page).toHaveURL(`/app${PATH}/create`)
  await expect(page).toHaveTitle("Page editor - Medusa")
  await expect(field(page, "Title")).toBeFocused()
  await expect(progress(page)).toHaveText("Nothing to save yet")
  await expectExamples(page, "About us", "/about-us")
  await close(page)
  await expect(editor(page)).toBeHidden()
  await expect(page).toHaveURL(`/app${PATH}`)
  await expect(create).toBeFocused()

  // It keeps the list's query.
  await page.goto(`/app${PATH}?order=title`)
  await create.click()
  await expect(page).toHaveURL(`/app${PATH}/create?order=title`)
  // What was undone is no page either.
  await field(page, "Title").pressSequentially("A")
  await page.keyboard.press("Backspace")
  await page.keyboard.press("Escape")
  await expect(editor(page)).toBeHidden()
  await expect(page).toHaveURL(`/app${PATH}?order=title`)
  await expect(create).toBeFocused()
  expect((await get(ENTRIES)).count).toBe(0)

  // After the first page, the button is above the list, and has the focus there.
  await create.click()
  await field(page, "Title").pressSequentially("About us")
  await close(page)
  await expect(titles(page)).toHaveText(["About us"])
  await expect(create).toHaveCount(0)
  await expect(
    page.getByRole("link", { name: "Create", exact: true })
  ).toBeFocused()
})

test("a new page is stored at the first change and gets its address", async ({
  page,
  get,
}) => {
  await openAdmin(page, PATH)
  await page.getByRole("link", { name: "Create page" }).click()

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
  /** Before the first publish, it is only below the title. */
  const expectNotInSettings = async () => {
    await tab(page, "Settings").click()
    await expect(field(page, "Description")).toBeVisible()
    await expect(field(page, "Address")).toHaveCount(0)
    await tab(page, "Content").click()
    await expect(field(page, "Address")).toBeVisible()
  }
  await expectNotInSettings()
  await field(page, "Title").fill("Über uns")
  await expect(field(page, "Address")).toHaveValue("/uber-uns")
  await expect(progress(page)).toHaveText("Saved")

  // Also when it is opened again.
  await page.reload()
  await expectNotInSettings()
  await field(page, "Title").fill("Winter sale")
  await expect(field(page, "Address")).toHaveValue("/winter-sale")

  await field(page, "Address").fill("sale")
  await field(page, "Title").fill("Summer sale")
  await expect(field(page, "Address")).toHaveValue("/sale")
  await expect(progress(page)).toHaveText("Saved")
  await page.reload()
  await field(page, "Title").fill("Sale of the year")
  await expect(field(page, "Address")).toHaveValue("/sale")

  // Nor when the page was ever published, also when it is offline again. The
  // address is only under Settings then.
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
    await expect(field(page, "Title")).toBeVisible()
    await expect(field(page, "Address")).toHaveCount(0)
    await field(page, "Title").fill(`Contact ${status}`)
    await tab(page, "Settings").click()
    await expect(field(page, "Address")).toHaveValue("/contact")
  }
})

test("an address can be typed at its start and in its middle", async ({
  page,
  post,
  get,
}) => {
  const { entry } = await post(ENTRIES, {
    type: "page",
    title: "About",
    slug: "about",
  })
  await openAdmin(page, `${PATH}/${entry.id}`)
  const address = field(page, "Address")
  await expect(address).toHaveValue("/about")

  await address.click()
  await page.keyboard.press("Home")
  await page.keyboard.type("all-")
  await expect(address).toHaveValue("/all-about")
  // The cursor is still behind what was typed.
  await page.keyboard.type("of-")
  await expect(address).toHaveValue("/all-of-about")
  await page.keyboard.press("Home")
  await page.keyboard.press("Delete")
  await expect(address).toHaveValue("/all-of-about")
  await page.keyboard.type("x")
  await expect(address).toHaveValue("/xall-of-about")
  await page.keyboard.press("Backspace")
  await page.keyboard.press("End")
  await page.keyboard.type("-us")
  await expect(address).toHaveValue("/all-of-about-us")
  await expect(progress(page)).toHaveText("Saved")
  expect((await get(`${ENTRIES}/${entry.id}`)).entry.draft.slug).toBe(
    "all-of-about-us"
  )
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
  await expect(field(page, "Address")).toHaveValue("/About us!")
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
  await expect(field(page, "Address")).toHaveValue("/About us!")

  await field(page, "Address").fill("/about-us")
  await expect(progress(page)).toHaveText("Saved")
  await expect(field(page, "Address")).not.toHaveAttribute("aria-invalid")
  expect(await draft()).toMatchObject({ title: "About us", slug: "about-us" })
})

test("every setting is there after a reload", async ({ page, post, get }) => {
  const { sales_channel: shop } = await post("/admin/sales-channels", {
    name: "Shop",
  })
  const { entry } = await post(ENTRIES, {
    type: "page",
    title: "About",
    slug: "about",
  })
  // Only then the address is a setting.
  await post(`${ENTRIES}/${entry.id}/publish`, { revision: 1 })
  await openAdmin(page, `${PATH}/${entry.id}`)
  await tab(page, "Settings").click()
  const channel = (name: string) =>
    editor(page).getByRole("checkbox", { name, exact: true })
  const place = (name: string) => editor(page).getByRole("radio", { name })
  const hidden = editor(page).getByRole("switch", {
    name: "Hide from search engines",
  })

  await expect(place("All sales channels")).toBeChecked()
  await expect(
    editor(page).getByRole("button", { name: "Add image: Sharing image" })
  ).toBeVisible()
  await field(page, "Address").fill("about-us")
  await place("Only some").click()
  await channel("Shop").click()
  await field(page, "Title").fill("All about us")
  await field(page, "Description").fill("Since 1990.\nAnd still here.")
  await hidden.click()
  await expect(editor(page)).toContainText("Unpublished changes")
  await expect(progress(page)).toHaveText("Saved")

  await page.reload()
  await tab(page, "Settings").click()
  await expect(field(page, "Address")).toHaveValue("/about-us")
  await expect(place("Only some")).toBeChecked()
  await expect(channel("Shop")).toBeChecked()
  await expect(channel("Default Sales Channel")).not.toBeChecked()
  await expect(field(page, "Title")).toHaveValue("All about us")
  await expect(field(page, "Description")).toHaveValue(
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
  await expect(field(page, "Title")).toBeVisible()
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
  await field(page, "Title").fill("About us")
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
    "Your changes are not saved. There is no connection to the server"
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

  // It can be tried at once too, which fails again here.
  await editor(page).getByRole("button", { name: "Try again" }).click()
  await expect(progress(page)).toHaveText("Not saved")
  await context.setOffline(false)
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
  await field(page, "Title").fill("Long")
  await expect(progress(page)).toHaveText("Saved, unpublished changes")

  const publish = editor(page).getByRole("button", { name: "Publish" })
  const parts = [
    editor(page),
    progress(page),
    publish,
    field(page, "Address"),
    field(page, "Description"),
    editor(page).getByRole("radio", { name: "Only some" }),
  ]
  for (const part of parts) {
    const box = (await part.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width)
  }
  // The state is below the title, and the button beside both.
  const name = editor(page).getByRole("heading", { level: 1 })
  const title = (await name.boundingBox())!
  const state = (await progress(page).boundingBox())!
  expect(title.y + title.height).toBeLessThanOrEqual(state.y)
  for (const { x, width } of [title, state]) {
    expect(x + width).toBeLessThanOrEqual((await publish.boundingBox())!.x)
  }
  // The preview has a tab of its own, and there is no key to press.
  await expect(editor(page).locator(".sfs-preview")).toBeHidden()
  await expect(editor(page).getByText("esc", { exact: true })).toBeHidden()
  const isScrolledSideways = await editor(page).evaluate((element) =>
    [element, ...element.querySelectorAll(".sfs-editor-body")].some(
      ({ scrollWidth, clientWidth }) => scrollWidth > clientWidth
    )
  )
  expect(isScrolledSideways).toBe(false)
})
