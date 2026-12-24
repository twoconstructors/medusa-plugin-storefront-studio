import type { Page } from "@playwright/test"
import {
  addUser,
  alert,
  answerOf,
  button,
  close,
  changesDialog,
  editor,
  ENTRIES,
  field,
  holdChanges,
  loseNextAnswer,
  OWN_ADDRESS,
  PATH,
  progress,
  prompt,
  richText,
  richTextBox,
  tab,
  toggle as bar,
  watchChanges,
} from "./editor"
import { expect, fillLogin, openAdmin, PHONE, signIn, test, titles } from "./test"

const copied = async (page: Page) =>
  (await page.evaluate(() => navigator.clipboard.readText())).replace(
    /\r\n/g,
    "\n"
  )

test("someone else's save is named, and what is not saved can be copied", async ({
  page,
  request,
  context,
  post,
  get,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  const { entry } = await post(ENTRIES, {
    type: "page",
    title: "About",
    slug: "about",
    blocks: [
      { type: "hero", fields: { heading: "Hello", text: "There" } },
      { type: "rich_text", fields: { content: richText("Since 1990") } },
      { type: "hero", fields: { heading: "Last" } },
    ],
  })
  const [first, second, last] = entry.draft.blocks
  const stored = async () => (await get(`${ENTRIES}/${entry.id}`)).entry.draft
  await openAdmin(page, `${PATH}/${entry.id}`)
  await bar(page, "Hero: Hello").click()
  await bar(page, "Rich text: Since 1990").click()

  const theirs = {
    title: "Theirs",
    slug: "about",
    blocks: [{ ...first, fields: { heading: "Their hello" } }, second, last],
  }
  await answerOf(
    request.post(`${ENTRIES}/${entry.id}`, {
      data: { revision: 1, ...theirs },
      headers: await addUser(request, "Ben", "O'Neil"),
    })
  )
  const before = await stored()

  // The refusal comes once all of it is changed.
  const changes = await holdChanges(page)
  await richTextBox(page).fill("Since 1985")
  await field(page, "Heading").fill("Hi")
  await bar(page, "Hero: Last").focus()
  await page.keyboard.press("Alt+ArrowUp")
  await field(page, "Title").fill("Mine")
  await changes.letOneThrough()

  await expect(changesDialog(page)).toHaveAccessibleName(
    "Ben O'Neil saved this page while you were editing"
  )
  await expect(changesDialog(page)).toContainText("Your last 5 changes aren’t saved.")
  // It opens while someone types, so no key can press one of its buttons.
  await expect(changesDialog(page)).toBeFocused()
  const changed = changesDialog(page).getByRole("listitem")
  await expect(changed).toHaveText([
    /^Title.*Mine/,
    /^Address.*\/mine/,
    /^Hero \(Hi\), Heading.*Hi/,
    /^Rich text, Text.*Since 1985/,
    /^Order of the blocks.*Changed$/,
  ])
  // An order has no text.
  await expect(changed.getByRole("button")).toHaveCount(4)

  const copy = (name: string) =>
    changesDialog(page).getByRole("button", { name, exact: true })
  await copy("Copy Rich text, Text").click()
  await expect(changesDialog(page).getByRole("status")).toHaveText(
    "Copied: Rich text, Text"
  )
  expect(await copied(page)).toBe("Since 1985")
  await copy("Copy Title").click()
  await expect(changesDialog(page).getByRole("status")).toHaveText("Copied: Title")
  expect(await copied(page)).toBe("Mine")
  await copy("Copy all").click()
  await expect(changesDialog(page).getByRole("status")).toHaveText(
    "All texts are copied."
  )
  expect(await copied(page)).toBe(
    [
      "Title\nMine",
      "Address\n/mine",
      "Hero (Hi), Heading\nHi",
      "Rich text, Text\nSince 1985",
    ].join("\n\n")
  )
  expect(await stored()).toEqual(before)

  await changesDialog(page).getByRole("button", { name: "Load Ben O'Neil’s version" }).click()
  await expect(changesDialog(page)).toBeHidden()
  await expect(progress(page)).toHaveText("Saved")
  await expect(field(page, "Title")).toHaveValue("Theirs")
  await expect(field(page, "Title")).toBeFocused()
  // The blocks that were open still are.
  await expect(field(page, "Heading")).toHaveValue("Their hello")
  await expect(richTextBox(page)).toHaveText("Since 1990")
  expect(await stored()).toEqual(before)

  await field(page, "Title").fill("Both")
  await changes.letOneThrough()
  await expect(progress(page)).toHaveText("Saved")
  expect(changes.count()).toBe(2)
  expect(await stored()).toMatchObject({
    revision: 3,
    title: "Both",
    // Their address was not what their title gives, so it stays.
    slug: "about",
    blocks: before.blocks,
  })
})

test("a save without a name says so, and nothing is sent any more", async ({
  page,
  request,
  post,
  get,
}) => {
  const { entry } = await post(ENTRIES, { type: "page", title: "About" })
  const { api_key } = await post("/admin/api-keys", {
    title: "Import",
    type: "secret",
  })
  await openAdmin(page, `${PATH}/${entry.id}`)
  await expect(field(page, "Title")).toHaveValue("About")
  await answerOf(
    request.post(`${ENTRIES}/${entry.id}`, {
      data: { revision: 1, title: "Imported" },
      headers: {
        authorization: `Basic ${Buffer.from(`${api_key.token}:`).toString("base64")}`,
      },
    })
  )
  const sent = watchChanges(page)

  await field(page, "Title").fill("Mine")

  await expect(changesDialog(page)).toHaveAccessibleName(
    "This page was saved while you were editing"
  )
  await page.keyboard.press("Escape")
  await expect(changesDialog(page)).toBeHidden()
  await expect(field(page, "Title")).toHaveValue("Mine")
  await expect(field(page, "Title")).toBeFocused()
  await expect(alert(page)).toContainText(
    "Your changes are not saved. Someone else saved this page first."
  )
  await expect(button(page, "Try again")).toBeHidden()
  await field(page, "Title").fill("Mine too")
  await page.waitForTimeout(1_000)
  expect(sent).toHaveLength(1)
  await expect(progress(page)).toHaveText("Not saved")

  // Whoever leaves is asked, and whoever stays gets the list again.
  await close(page)
  await expect(prompt(page)).toContainText("Leave without saving?")
  await prompt(page).getByRole("button", { name: "Keep editing" }).click()
  await button(page, "Show unsaved changes").click()
  await expect(changesDialog(page)).toContainText("Mine too")

  // Without a connection, the newer version cannot be loaded, and nothing is lost.
  const one = `**${ENTRIES}/${entry.id}`
  await page.route(one, (route) => route.abort())
  const load = changesDialog(page).getByRole("button", {
    name: "Load the newer version",
  })
  await load.click()
  await expect(changesDialog(page).getByRole("alert")).toContainText(
    "Check your connection and try again."
  )
  await expect(changesDialog(page)).toContainText("Mine too")
  await page.unroute(one)
  await load.click()
  await expect(field(page, "Title")).toHaveValue("Imported")
  await expect(alert(page)).toBeHidden()
  await field(page, "Title").fill("Mine again")
  await expect(progress(page)).toHaveText("Saved")
  const { draft } = (await get(`${ENTRIES}/${entry.id}`)).entry
  expect(draft).toMatchObject({ revision: 3, title: "Mine again" })
})

test("a lost connection that comes back needs no click", async ({
  page,
  context,
  post,
  get,
}) => {
  const { entry } = await post(ENTRIES, { type: "page", title: "About" })
  await openAdmin(page, `${PATH}/${entry.id}`)
  await expect(field(page, "Title")).toHaveValue("About")
  await context.setOffline(true)

  await field(page, "Title").fill("About us")
  await expect(progress(page)).toHaveText("Not saved")
  await expect(alert(page)).toContainText("Saving is tried again by itself.")
  await field(page, "Title").fill("All about us")
  await page.waitForTimeout(1_000)
  await expect(progress(page)).toHaveText("Not saved")
  await expect(field(page, "Title")).toHaveValue("All about us")
  await expect(field(page, "Title")).toBeFocused()

  await context.setOffline(false)
  await expect(progress(page)).toHaveText("Saved")
  await expect(alert(page)).toBeHidden()
  const { draft } = (await get(`${ENTRIES}/${entry.id}`)).entry
  expect(draft).toMatchObject({ revision: 2, title: "All about us" })

  // While it asks about leaving, it saves too, and then there is nothing to ask.
  await context.setOffline(true)
  await field(page, "Title").fill("Us")
  await close(page)
  await expect(prompt(page)).toContainText("Leave without saving?")
  await context.setOffline(false)
  await expect(editor(page)).toBeHidden()
  await expect(titles(page)).toHaveText(["Us"])
})

test("a new page without a connection is created once, when it is back", async ({
  page,
  context,
  get,
}) => {
  await openAdmin(page, `${PATH}/create`)
  await expect(field(page, "Title")).toBeFocused()
  await context.setOffline(true)
  await field(page, "Title").fill("Contact")
  await expect(progress(page)).toHaveText("Not saved")
  await expect(button(page, "Create it again")).toBeHidden()

  await context.setOffline(false)
  await expect(page).toHaveURL(OWN_ADDRESS)
  await expect(progress(page)).toHaveText("Saved")
  expect((await get(ENTRIES)).count).toBe(1)
})

test("a save whose answer is lost is no conflict", async ({
  page,
  post,
  get,
}) => {
  const { entry } = await post(ENTRIES, {
    type: "page",
    title: "About",
    slug: "about",
    translations: { "de-DE": { title: { value: "Über" } } },
    blocks: [{ type: "hero", fields: { heading: "Hello" } }],
  })
  await openAdmin(page, `${PATH}/${entry.id}`)
  await expect(field(page, "Title")).toHaveValue("About")
  await loseNextAnswer(page)

  // With a new block, whose id was in the answer.
  await button(page, "Hero: Hello actions").click()
  await page.getByRole("menuitem", { name: "Duplicate" }).click()
  await field(page, "Title").fill("About us")
  await expect(progress(page)).toHaveText("Not saved")
  const saved = (await get(`${ENTRIES}/${entry.id}`)).entry.draft
  expect(saved).toMatchObject({ revision: 2, title: "About us" })
  await field(page, "Title").fill("All about us")

  await expect(progress(page)).toHaveText("Saved")
  await expect(field(page, "Title")).toHaveValue("All about us")
  const { draft } = (await get(`${ENTRIES}/${entry.id}`)).entry
  expect(draft).toEqual({
    ...saved,
    revision: 3,
    title: "All about us",
    slug: "all-about-us",
    saved_at: expect.any(String),
  })
})

test("a create whose answer is lost is not repeated unseen", async ({
  page,
  get,
}) => {
  await openAdmin(page, `${PATH}/create`)
  await loseNextAnswer(page)
  const sent = watchChanges(page)

  await field(page, "Title").fill("Contact")

  await expect(alert(page)).toContainText("it may exist already")
  await field(page, "Title").fill("Contact us")
  // Longer than the first wait for a connection.
  await page.waitForTimeout(3_000)
  expect(sent).toHaveLength(1)
  expect((await get(ENTRIES)).count).toBe(1)

  const opened = page.waitForEvent("popup")
  await editor(page)
    .getByRole("link", { name: "Open the list of pages" })
    .click()
  const list = await opened
  await expect(titles(list)).toHaveText(["Contact"])
  await list.close()

  await button(page, "Create it again").click()
  await expect(page).toHaveURL(OWN_ADDRESS)
  await expect(progress(page)).toHaveText("Saved")
  await expect(field(page, "Title")).toHaveValue("Contact us")
  expect((await get(ENTRIES)).count).toBe(2)
})

test("a page that was deleted meanwhile says so, and keeps the texts", async ({
  page,
  request,
  context,
  post,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  const { entry } = await post(ENTRIES, { type: "page", title: "About" })
  await openAdmin(page, `${PATH}/${entry.id}`)
  await expect(field(page, "Title")).toHaveValue("About")
  await answerOf(
    request.delete(`${ENTRIES}/${entry.id}`, {
      headers: await signIn(request),
    })
  )

  await tab(page, "Settings").click()
  await field(page, "Title").fill("All about us")

  await expect(alert(page)).toContainText(
    "This page was deleted in the meantime."
  )
  await expect(button(page, "Try again")).toBeHidden()
  await button(page, "Show unsaved changes").click()
  const changes = changesDialog(page, "Unsaved changes")
  await expect(changes.getByRole("listitem")).toHaveText([
    /^Search engines and sharing, Title.*All about us/,
  ])
  await expect(
    changes.getByRole("button", { name: /^Load/ })
  ).toBeHidden()
  await changes.getByRole("button", { name: "Copy Search engines and sharing, Title" }).click()
  await expect(changes.getByRole("status")).toHaveText(
    "Copied: Search engines and sharing, Title"
  )
  expect(await copied(page)).toBe("All about us")
  await page.keyboard.press("Escape")
  await expect(changes).toBeHidden()

  await close(page)
  await prompt(page)
    .getByRole("button", { name: "Leave without saving" })
    .click()
  await expect(editor(page)).toBeHidden()
  await expect(page).toHaveURL(`/app${PATH}`)
})

test("after an ended login, signing in beside it saves the changes", async ({
  page,
  post,
  get,
}) => {
  const { entry } = await post(ENTRIES, { type: "page", title: "About" })
  await openAdmin(page, `${PATH}/${entry.id}`)
  await expect(field(page, "Title")).toHaveValue("About")
  // With this store's `ADMIN_AUTH_TYPE=jwt`, the admin keeps its login here, for all
  // tabs. The server refuses this one as it does one that has expired.
  await page.evaluate(() => localStorage.setItem("medusa_auth_token", "ended"))

  await field(page, "Title").fill("About us")

  await expect(alert(page)).toContainText("Your login has ended.")
  await button(page, "Show unsaved changes").click()
  await expect(changesDialog(page, "Unsaved changes")).toContainText("About us")
  await page.keyboard.press("Escape")

  const opened = page.waitForEvent("popup")
  await editor(page).getByRole("link", { name: "Sign in" }).click()
  const login = await opened
  await fillLogin(login)
  await expect(login).not.toHaveURL(/login/)
  await login.close()

  await button(page, "Try again").click()
  await expect(progress(page)).toHaveText("Saved")
  await expect(alert(page)).toBeHidden()
  const { draft } = (await get(`${ENTRIES}/${entry.id}`)).entry
  expect(draft.title).toBe("About us")
})

test("on a phone, the list of changes fits the screen", async ({
  page,
  post,
}) => {
  const { entry } = await post(ENTRIES, {
    type: "page",
    title: "About",
    slug: "about",
  })
  await page.setViewportSize(PHONE)
  await openAdmin(page, `${PATH}/${entry.id}`)
  await expect(field(page, "Title")).toHaveValue("About")
  await post(`${ENTRIES}/${entry.id}`, {
    revision: 1,
    title: "Theirs",
    slug: "about",
  })

  await field(page, "Title").fill(`A-title-without-a-space-${"x".repeat(100)}`)

  const buttons = ["Copy Title", "Copy both", /^Load /].map((name) =>
    changesDialog(page).getByRole("button", { name })
  )
  // It opens with a movement.
  await expect(async () => {
    for (const part of [changesDialog(page), ...buttons]) {
      const box = (await part.boundingBox())!
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width)
      expect(box.height).toBeGreaterThanOrEqual(44)
    }
  }).toPass({ timeout: 5_000 })
  await expect(changesDialog(page).getByRole("listitem").first()).toBeVisible()
  const isScrolledSideways = await changesDialog(page).evaluate((element) =>
    [element, ...element.querySelectorAll("*")].some(
      ({ scrollWidth, clientWidth }) =>
        clientWidth > 0 && scrollWidth > clientWidth + 1
    )
  )
  expect(isScrolledSideways).toBe(false)
})
