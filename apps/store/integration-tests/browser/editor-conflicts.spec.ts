import type { APIRequestContext, Page } from "@playwright/test"
import {
  close,
  editor,
  ENTRIES,
  field,
  holdChanges,
  OWN_ADDRESS,
  PATH,
  progress,
  prompt,
  tab,
  watchChanges,
} from "./editor"
import { expect, fillLogin, openAdmin, PHONE, signIn, test, titles } from "./test"

const drawer = (page: Page, name = "Someone else saved first") =>
  page.getByRole("dialog", { name })
const alert = (page: Page) => editor(page).getByRole("alert")
const button = (page: Page, name: string) =>
  editor(page).getByRole("button", { name, exact: true })
const bar = (page: Page, name: string) => button(page, name)

const document = (text: string) =>
  JSON.stringify({
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text }] }],
  })

/** Adds another user, and gives back the headers for a request of theirs. */
async function addUser(
  request: APIRequestContext,
  first_name: string,
  last_name: string
) {
  const email = `${first_name}-${Date.now()}@example.com`.toLowerCase()
  const user = { email, password: "supersecret" }
  const { invite } = await answerOf(
    request.post("/admin/invites", {
      data: { email },
      headers: await signIn(request),
    })
  )
  const { token } = await answerOf(
    request.post("/auth/user/emailpass/register", { data: user })
  )
  await answerOf(
    request.post(`/admin/invites/accept?token=${invite.token}`, {
      data: { email, first_name, last_name },
      headers: { authorization: `Bearer ${token}` },
    })
  )
  return await signIn(request, user)
}

async function answerOf(
  request: ReturnType<APIRequestContext["post"]>
): Promise<any> {
  const answer = await request
  expect(answer.ok(), await answer.text()).toBe(true)
  return await answer.json()
}

/** Lets the next change reach the server, but not its answer the browser. */
async function loseNextAnswer(page: Page) {
  let isLost = false
  await page.route(`**${ENTRIES}**`, async (route) => {
    if (route.request().method() !== "POST" || isLost) {
      await route.fallback()
      return
    }
    isLost = true
    await route.fetch()
    await route.abort("connectionreset")
  })
}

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
      { type: "rich_text", fields: { content: document("Since 1990") } },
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
  await field(page, "Content").fill("Since 1985")
  await field(page, "Heading").fill("Hi")
  await bar(page, "Hero: Last").focus()
  await page.keyboard.press("Alt+ArrowUp")
  await field(page, "Title").fill("Mine")
  await changes.letOneThrough()

  await expect(drawer(page)).toContainText(
    "Ben O'Neil saved this page in the meantime"
  )
  // It opens while someone types, so no key can press one of its buttons.
  await expect(drawer(page)).toBeFocused()
  const part = (name: string) => drawer(page).getByRole("region", { name })
  await expect(drawer(page).getByRole("region")).toHaveCount(3)
  await expect(part("Page").getByRole("listitem")).toHaveText([
    /^Title.*Mine$/,
    /^Address.*mine$/,
    /^Order of the blocks.*Changed$/,
  ])
  await expect(part("Hero: Hi").getByRole("listitem")).toHaveText([
    /^Heading.*Hi$/,
  ])
  await expect(part("Rich text: Since 1985").getByRole("listitem")).toHaveText([
    /^Content.*Since 1985$/,
  ])
  // An order has no text.
  await expect(part("Page").getByRole("button")).toHaveCount(2)

  await part("Rich text: Since 1985").getByRole("button").click()
  await expect(drawer(page).getByRole("status")).toHaveText(
    "Copied: Rich text: Since 1985 – Content"
  )
  expect(await copied(page)).toBe("Since 1985")
  await part("Page").getByRole("button", { name: "Copy Title" }).click()
  await expect(drawer(page).getByRole("status")).toHaveText("Copied: Title")
  expect(await copied(page)).toBe("Mine")
  await drawer(page).getByRole("button", { name: "Copy all" }).click()
  await expect(drawer(page).getByRole("status")).toHaveText(
    "All texts are copied."
  )
  expect(await copied(page)).toBe(
    [
      "Title\nMine",
      "Address\nmine",
      "Hero: Hi – Heading\nHi",
      "Rich text: Since 1985 – Content\nSince 1985",
    ].join("\n\n")
  )
  expect(await stored()).toEqual(before)

  await drawer(page).getByRole("button", { name: "Load newer version" }).click()
  await expect(drawer(page)).toBeHidden()
  await expect(progress(page)).toHaveText("Saved")
  await expect(field(page, "Title")).toHaveValue("Theirs")
  await expect(field(page, "Title")).toBeFocused()
  // The blocks that were open still are.
  await expect(field(page, "Heading")).toHaveValue("Their hello")
  await expect(field(page, "Content")).toHaveText("Since 1990")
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

  await expect(drawer(page)).toContainText(
    "This page was saved in the meantime, for example by an import"
  )
  await page.keyboard.press("Escape")
  await expect(drawer(page)).toBeHidden()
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
  await expect(drawer(page)).toContainText("Mine too")

  // Without a connection, the newer version cannot be loaded, and nothing is lost.
  const one = `**${ENTRIES}/${entry.id}`
  await page.route(one, (route) => route.abort())
  const load = drawer(page).getByRole("button", { name: "Load newer version" })
  await load.click()
  await expect(drawer(page).getByRole("alert")).toContainText(
    "Check your connection and try again."
  )
  await expect(drawer(page)).toContainText("Mine too")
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
  await button(page, "Actions for Hero: Hello").click()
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
  await field(page, "SEO title").fill("All about us")

  await expect(alert(page)).toContainText(
    "This page was deleted in the meantime."
  )
  await expect(button(page, "Try again")).toBeHidden()
  await button(page, "Show unsaved changes").click()
  const changes = drawer(page, "Unsaved changes")
  await expect(changes.getByRole("listitem")).toHaveText([
    /^SEO title.*All about us$/,
  ])
  await expect(
    changes.getByRole("button", { name: "Load newer version" })
  ).toBeHidden()
  await changes.getByRole("button", { name: "Copy SEO title" }).click()
  await expect(changes.getByRole("status")).toHaveText("Copied: SEO title")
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
  await expect(drawer(page, "Unsaved changes")).toContainText("About us")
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
  const { entry } = await post(ENTRIES, { type: "page", title: "About" })
  await page.setViewportSize(PHONE)
  await openAdmin(page, `${PATH}/${entry.id}`)
  await expect(field(page, "Title")).toHaveValue("About")
  await post(`${ENTRIES}/${entry.id}`, { revision: 1, title: "Theirs" })

  await field(page, "Title").fill(`A-title-without-a-space-${"x".repeat(100)}`)

  const buttons = ["Copy Title", "Copy all", "Load newer version"].map((name) =>
    drawer(page).getByRole("button", { name })
  )
  // The drawer slides in first.
  await expect(async () => {
    for (const part of [drawer(page), ...buttons]) {
      const box = (await part.boundingBox())!
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width)
      expect(box.height).toBeGreaterThanOrEqual(44)
    }
  }).toPass({ timeout: 5_000 })
  await expect(drawer(page).getByRole("listitem").first()).toBeVisible()
  const isScrolledSideways = await drawer(page).evaluate((element) =>
    [element, ...element.querySelectorAll("*")].some(
      ({ scrollWidth, clientWidth }) =>
        clientWidth > 0 && scrollWidth > clientWidth + 1
    )
  )
  expect(isScrolledSideways).toBe(false)
})
