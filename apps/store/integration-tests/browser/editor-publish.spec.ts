import type { Page } from "@playwright/test"
import {
  addUser,
  alert,
  answerOf,
  button,
  changesDialog,
  close,
  editor,
  ENTRIES,
  expectLive,
  field,
  holdChanges,
  liveMessage,
  loseNextAnswer,
  OWN_ADDRESS,
  PATH,
  progress,
  publishPage,
  publishSummary,
  richText,
  richTextBox,
  tab,
  tapHeight,
  toggle,
  watchChanges,
} from "./editor"
import { expect, openAdmin, PHONE, setLocales, test, titles } from "./test"

type Post = (path: string, body: object) => Promise<any>

const publish = (page: Page) => button(page, "Publish")
const problems = (page: Page) =>
  editor(page).getByRole("region", { name: /^Fix \d+ things? to publish$/ })
const listed = (page: Page) => problems(page).getByRole("listitem")

async function createLive(post: Post, content: object) {
  const { entry } = await post(ENTRIES, { type: "page", ...content })
  return (await post(`${ENTRIES}/${entry.id}/publish`, { revision: 1 })).entry
}

test("a page goes live with its last letter, and again after a change", async ({
  page,
  get,
}) => {
  await openAdmin(page, `${PATH}/create`)
  await expect(publish(page)).toBeDisabled()
  await expect(publish(page)).toHaveAccessibleDescription(
    "There is nothing to publish yet."
  )
  const sent = watchChanges(page)

  await field(page, "Title").pressSequentially("Contact")
  // Long before the pause that starts a save.
  await publishPage(page)

  await expectLive(page, "Contact")
  await expect(page).toHaveURL(OWN_ADDRESS)
  expect(sent.filter((path) => path.endsWith("/publish"))).toHaveLength(1)
  const { entries } = await get(ENTRIES)
  expect(entries).toHaveLength(1)
  const read = async () => (await get(`${ENTRIES}/${entries[0].id}`)).entry
  expect(await read()).toMatchObject({
    status: "published",
    draft: { title: "Contact", slug: "contact" },
    live: { slug: "contact" },
  })
  await expect(editor(page).getByText("Published", { exact: true })).toBeVisible()
  await expect(publish(page)).toBeDisabled()
  await expect(publish(page)).toHaveAccessibleDescription(
    "Nothing has changed since the last publish."
  )
  await expect(publish(page)).toBeFocused()
  // The message is outside the editor, and is read to a screen reader inside.
  await expect(editor(page).getByText("Contact is live")).toBeAttached()
  // A click on it is not one outside the editor, which would close it.
  await liveMessage(page, "Contact").getByText("Contact is live").click()
  await expect(editor(page)).toBeVisible()
  await expect(publish(page)).toBeFocused()
  // From now on, visitors know the address, and it is a setting.
  await expect(field(page, "Address")).toHaveCount(0)
  await tab(page, "Settings").click()
  await expect(field(page, "Address")).toHaveValue("/contact")
  await tab(page, "Content").click()

  await field(page, "Title").fill("Contact us")
  await expect(progress(page)).toHaveText("Saved")
  await expect(editor(page)).toContainText("Unpublished changes")
  expect((await read()).status).toBe("changed")

  const changes = await holdChanges(page)
  await publishPage(page)
  await expect(progress(page)).toHaveText("Publishing…")
  await expect(publish(page)).toBeDisabled()
  await expect(editor(page).locator(".sfs-editor-form[inert]")).not.toHaveCount(
    0
  )
  // The button cannot be used a second time, by the keyboard either.
  await page.keyboard.press("Enter")
  await changes.letOneThrough()
  await expectLive(page, "Contact us")
  expect(changes.count()).toBe(1)
  await field(page, "Title").click()
  await expect(field(page, "Title")).toBeFocused()
  expect(await read()).toMatchObject({
    status: "published",
    draft: { title: "Contact us", slug: "contact" },
  })
})

test("everything that is missing is listed at once, with a way to it", async ({
  page,
  post,
  get,
}) => {
  const { entry } = await post(ENTRIES, {
    type: "page",
    slug: "about",
    blocks: [
      { type: "hero", fields: { button_label: "Contact" } },
      { type: "rich_text" },
    ],
  })
  await openAdmin(page, `${PATH}/${entry.id}`)
  const blockTitles = editor(page).getByRole("heading", { level: 3 })
  await expect(blockTitles).toHaveText([/Contact$/, /No text$/])
  await tab(page, "Settings").click()

  await publishPage(page)

  await expect(problems(page)).toBeFocused()
  await expect(problems(page)).toHaveAccessibleName(
    "Fix 4 things to publish"
  )
  await expect(listed(page)).toHaveText([
    "Add a title",
    "Hero: add a heading",
    "Hero: add a button link, or leave both empty",
    "Rich text: add text",
  ])
  await expect(progress(page)).toHaveText("Saved")
  expect((await get(`${ENTRIES}/${entry.id}`)).entry.status).toBe("draft")
  const link = (name: RegExp) =>
    problems(page).getByRole("button", { name })

  // From the other tab, to a field, which then says it too.
  await link(/^Add a title$/).click()
  await expect(field(page, "Title")).toBeFocused()
  await expect(field(page, "Title")).toHaveAccessibleDescription(
    "Add a title"
  )
  // What is missing is told also where there is another text.
  await expect(blockTitles).toHaveText([/No heading$/, /No text$/])
  await expect(toggle(page, "Hero: Contact")).toHaveAccessibleDescription(
    "2 to fix"
  )
  await expect(toggle(page, "Rich text")).toHaveAccessibleDescription(
    "1 to fix"
  )
  await field(page, "Title").pressSequentially("A")
  await expect(listed(page)).toHaveCount(3)
  await expect(field(page, "Title")).toBeFocused()

  // Into blocks that are closed.
  await link(/: add a heading$/).click()
  await expect(field(page, "Heading")).toBeFocused()
  await page.keyboard.type("Hello")
  await expect(listed(page)).toHaveCount(2)
  await link(/: add text$/).click()
  await expect(richTextBox(page)).toBeFocused()
  await page.keyboard.type("Hi")
  await expect(problems(page)).toHaveAccessibleName(
    "Fix 1 thing to publish"
  )
  await link(/: add a button link/).click()
  await expect(field(page, "Button link")).toBeFocused()
  // Without its other half, nothing is missing.
  await field(page, "Button label").fill("")
  await expect(problems(page)).toBeHidden()

  await publishPage(page)
  await expectLive(page, "A")
})

test("an address in use is told while typing, and again on publish", async ({
  page,
  post,
}) => {
  await createLive(post, { title: "About", slug: "about" })
  await openAdmin(page, `${PATH}/create`)
  const inUse = "“About” already uses this address"

  await field(page, "Title").fill("About")

  await expect(field(page, "Address")).toHaveAccessibleDescription(inUse)
  await expect(field(page, "Address")).toHaveAttribute("aria-invalid", "true")
  await expect(progress(page)).toHaveText("Saved")
  await expect(problems(page)).toBeHidden()

  await publishPage(page)
  await expect(listed(page)).toHaveText([`Address: ${inUse}`])
  await expect(field(page, "Address")).toHaveAttribute("aria-invalid", "true")
  const link = problems(page).getByRole("button", { name: /^Address:/ })
  await tab(page, "Settings").click()
  await link.click()
  await expect(tab(page, "Content")).toHaveAttribute("aria-selected", "true")
  await expect(field(page, "Address")).toBeFocused()

  await field(page, "Address").fill("about-us")
  await expect(problems(page)).toBeHidden()
  await expect(field(page, "Address")).not.toHaveAttribute("aria-invalid")
  await expect(progress(page)).toHaveText("Saved")
  await expect(field(page, "Address")).toHaveAccessibleDescription("")
  await publishPage(page)
  await expectLive(page, "About")

  // Published just now, it has its address in the other tab.
  await tab(page, "Settings").click()
  await field(page, "Address").fill("about")
  await expect(field(page, "Address")).toHaveAccessibleDescription(inUse)
  await tab(page, "Content").click()
  await publishPage(page)
  await expect(listed(page)).toHaveText([`Address: ${inUse}`])
  await link.click()
  await expect(tab(page, "Settings")).toHaveAttribute("aria-selected", "true")
  await expect(field(page, "Address")).toBeFocused()
})

test("an address in use names the page and the channels that share it", async ({
  page,
  post,
}) => {
  const channel = async (name: string) =>
    (await post("/admin/sales-channels", { name })).sales_channel.id
  const shop = await channel("Shop")
  const wholesale = await channel("Wholesale")
  await createLive(post, {
    title: "Team",
    slug: "team",
    sales_channel_ids: [wholesale],
  })
  const { entry } = await post(ENTRIES, {
    type: "page",
    title: "About",
    slug: "about",
    sales_channel_ids: [shop, wholesale],
  })
  await openAdmin(page, `${PATH}/${entry.id}`)

  await field(page, "Address").fill("/team")

  await expect(field(page, "Address")).toHaveAccessibleDescription(
    "“Team” already uses this address in Wholesale"
  )
  // It is only taken there.
  await tab(page, "Settings").click()
  await editor(page).getByRole("checkbox", { name: "Wholesale" }).click()
  await tab(page, "Content").click()
  await expect(field(page, "Address")).not.toHaveAttribute("aria-invalid")
})

test("a homepage cannot leave the channel that shows it", async ({
  page,
  post,
}) => {
  const { sales_channel: shop } = await post("/admin/sales-channels", {
    name: "Shop",
  })
  const { id } = await createLive(post, { title: "Home", slug: "home" })
  await post("/admin/content/placements", {
    role: "homepage",
    entry_id: id,
    sales_channel_id: shop.id,
  })
  await openAdmin(page, `${PATH}/${id}`)
  await tab(page, "Settings").click()
  const radio = (name: string) => editor(page).getByRole("radio", { name })
  await radio("Only some").click()
  await editor(page)
    .getByRole("checkbox", { name: "Default Sales Channel" })
    .click()
  await tab(page, "Content").click()

  await publishPage(page)

  await expect(listed(page)).toHaveText([
    /^Sales channels.*This page is a homepage/,
  ])
  await problems(page).getByRole("button", { name: /^Sales channels:/ }).click()
  await expect(radio("Only some")).toBeFocused()
  await radio("All sales channels").click()
  await expect(problems(page)).toBeHidden()
  await publishPage(page)
  await expectLive(page, "Home")
})

test.describe("with a second language", () => {
  test.beforeEach(({ get, post }) => setLocales(get, post, "de-DE"))
  test.afterEach(({ get, post }) => setLocales(get, post))

  test("a problem of a translation leads to it", async ({
    page,
    get,
    post,
  }) => {
    const german = (slug: string) => ({
      "de-DE": { title: { value: "Über" }, slug },
    })
    await createLive(post, {
      title: "Team",
      slug: "team",
      translations: german("wir"),
    })
    const { id } = await createLive(post, {
      title: "About",
      slug: "about",
      translations: german("ueber"),
    })
    const { translations } = await get(
      `/admin/translations?reference_id=${id}&locale_code=de-DE`
    )
    await post("/admin/translations/batch", {
      update: [{ id: translations[0].id, translations: { title: "Über uns" } }],
    })
    await post(`${ENTRIES}/${id}`, {
      revision: 1,
      title: "About",
      slug: "about",
      translations: german("wir"),
    })
    await openAdmin(page, `${PATH}/${id}`)
    await field(page, "Title").fill("About us")

    await publishPage(page)

    await expect(listed(page)).toHaveText([
      /^Title \(German\): This text was changed in Medusa/,
      "Address (German): “Team” already uses this address",
    ])
    await tab(page, "Settings").click()
    await problems(page).getByRole("button", { name: /^Title/ }).click()
    // Its field is there again when one of the two texts is chosen.
    await expect(button(page, "Keep the draft: Title")).toBeFocused()
    await expect(field(page, "Title")).toHaveCount(0)
    await expect(editor(page)).toContainText("English: About us")
    await expect(
      editor(page).getByRole("combobox", { name: "Language" })
    ).toHaveText("German")

    // They stay after a change of the original, until a publish says that they
    // are solved.
    await editor(page).getByRole("combobox", { name: "Language" }).click()
    await page.getByRole("option", { name: "Original" }).click()
    await field(page, "Title").fill("All about us")
    await expect(progress(page)).toHaveText("Saved")
    await expect(listed(page)).toHaveCount(2)
    await post("/admin/translations/batch", {
      update: [{ id: translations[0].id, translations: { title: "Über" } }],
    })
    await publishPage(page)
    await expect(listed(page)).toHaveText([/^Address \(German\)/])
  })

  test("a problem leads to a link that has a translation only in Medusa", async ({
    page,
    get,
    post,
  }) => {
    const { id, draft } = await createLive(post, {
      title: "Home",
      slug: "home",
      blocks: [
        {
          type: "hero",
          fields: {
            heading: "Hello",
            button_label: "Shop",
            button_link: "/shop",
          },
        },
      ],
    })
    const row = {
      reference: "storefront_studio_hero",
      reference_id: draft.blocks[0].id,
      locale_code: "de-DE",
    }
    await post("/admin/translations/batch", {
      create: [{ ...row, translations: { button_link: "/laden" } }],
    })
    await openAdmin(page, `${PATH}/${id}`)
    await field(page, "Title").fill("Welcome")
    await publishPage(page)

    await expect(listed(page)).toHaveCount(1)
    await problems(page).getByRole("button").click()
    await expect(
      editor(page).getByRole("combobox", { name: "Language" })
    ).toHaveText("German")
    await expect(button(page, "Keep the draft: Button link")).toBeFocused()
    const versions = editor(page).getByRole("group", { name: "Button link" })
    await expect(versions).toContainText("In this draft/shop, same as in English")
    await expect(versions).toContainText("Live now/laden")

    // Once it is solved there, the link is the original's again.
    const { translations } = await get(
      `/admin/translations?reference_id=${row.reference_id}&locale_code=de-DE`
    )
    await post("/admin/translations/batch", {
      update: [{ id: translations[0].id, translations: { button_link: "" } }],
    })
    await publishPage(page)
    await expectLive(page, "Welcome")
    await expect(button(page, "Change Button link")).toBeVisible()
  })
})

test("a publish stops when someone else saved, and shows theirs first", async ({
  page,
  request,
  post,
  get,
}) => {
  const { entry } = await post(ENTRIES, {
    type: "page",
    title: "About",
    slug: "about",
  })
  await openAdmin(page, `${PATH}/${entry.id}`)
  await expect(field(page, "Title")).toHaveValue("About")
  await answerOf(
    request.post(`${ENTRIES}/${entry.id}`, {
      data: { revision: 1, title: "Theirs", slug: "about" },
      headers: await addUser(request, "Ben", "O'Neil"),
    })
  )

  await publishPage(page)

  await expect(changesDialog(page)).toHaveAccessibleName(
    "Ben O'Neil saved this page while you were editing"
  )
  await expect(changesDialog(page)).toContainText(
    "The page was not published. Load Ben O'Neil’s version, look at it"
  )
  await page.keyboard.press("Escape")
  await expect(changesDialog(page)).toBeHidden()
  await expect(alert(page)).toContainText("The page was not published.")
  await expect(publish(page)).toBeDisabled()
  await expect(publish(page)).toHaveAccessibleDescription(
    "There is a newer version. Load it first."
  )
  expect((await get(`${ENTRIES}/${entry.id}`)).entry.status).toBe("draft")

  const load = "Load Ben O'Neil’s version"
  await button(page, load).click()
  await changesDialog(page).getByRole("button", { name: load }).click()
  await expect(field(page, "Title")).toHaveValue("Theirs")
  await expect(alert(page)).toBeHidden()
  await publishPage(page)
  await expectLive(page, "Theirs")
  expect((await get(`${ENTRIES}/${entry.id}`)).entry).toMatchObject({
    status: "published",
    draft: { title: "Theirs", revision: 2 },
  })
})

test("a publish without a connection waits for a click", async ({
  page,
  context,
  post,
  get,
}) => {
  const { entry } = await post(ENTRIES, {
    type: "page",
    title: "About",
    slug: "about",
  })
  const status = async () =>
    (await get(`${ENTRIES}/${entry.id}`)).entry.status
  await openAdmin(page, `${PATH}/${entry.id}`)
  await expect(field(page, "Title")).toHaveValue("About")
  await context.setOffline(true)

  await publishPage(page)

  await expect(alert(page)).toContainText("The page was not published.")
  await expect(alert(page)).toContainText("Your changes are saved. Try again.")
  await expect(progress(page)).toHaveText("Saved")
  await context.setOffline(false)
  // Longer than the first wait for a connection.
  await page.waitForTimeout(3_000)
  expect(await status()).toBe("draft")

  await button(page, "Try again").click()
  await publishSummary(page)
  await expectLive(page, "About")
  await expect(alert(page)).toBeHidden()
  expect(await status()).toBe("published")
})

test("a publish whose answer is lost is looked up, not repeated", async ({
  page,
  post,
}) => {
  const { entry } = await post(ENTRIES, {
    type: "page",
    title: "About",
    slug: "about",
  })
  await openAdmin(page, `${PATH}/${entry.id}`)
  await expect(field(page, "Title")).toHaveValue("About")
  const sent = watchChanges(page)
  await loseNextAnswer(page)

  await publishPage(page)
  await expectLive(page, "About")
  await expect(alert(page)).toBeHidden()
  expect(sent).toHaveLength(1)

  // The same, but the server cannot be asked either, for a while.
  await field(page, "Title").fill("About us")
  await expect(progress(page)).toHaveText("Saved")
  await loseNextAnswer(page)
  let isDown = true
  await page.route(`**${ENTRIES}/${entry.id}`, (route) =>
    isDown && route.request().method() === "GET"
      ? route.abort()
      : route.fallback()
  )
  await publishPage(page)
  await expect(alert(page)).toContainText("The page may be published already")
  isDown = false
  await expectLive(page, "About us")
  await expect(alert(page)).toBeHidden()
  expect(sent.filter((path) => path.endsWith("/publish"))).toHaveLength(2)
})

test("text typed after a lost publish is not called saved, and can be copied", async ({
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
  await expect(field(page, "Title")).toHaveValue("About")
  await loseNextAnswer(page)
  let isDown = true
  await page.route(`**${ENTRIES}/${entry.id}`, (route) =>
    isDown && route.request().method() === "GET"
      ? route.abort()
      : route.fallback()
  )
  await publishPage(page)
  await expect(alert(page)).toContainText("The page may be published already")

  await field(page, "Title").fill("About us")

  await expect(progress(page)).toHaveText("Not saved")
  await expect(alert(page)).toContainText("The page may be published already")
  await expect(alert(page)).toContainText("Your changes are not saved.")
  await expect(publish(page)).toHaveAccessibleDescription(
    "Your last changes are not saved."
  )
  await button(page, "Show unsaved changes").click()
  await expect(changesDialog(page, "Unsaved changes")).toContainText("About us")
  await page.keyboard.press("Escape")

  isDown = false
  await button(page, "Try again").click()
  await expect(progress(page)).toHaveText("Saved")
  await expect(alert(page)).toBeHidden()
  // It is live, but without what was typed since.
  await expect(editor(page)).toContainText("Unpublished changes")
  expect((await get(`${ENTRIES}/${entry.id}`)).entry).toMatchObject({
    status: "changed",
    draft: { title: "About us" },
    live: { title: "About" },
  })
})

test("closing during a publish that fails shows why", async ({
  page,
  post,
}) => {
  const { entry } = await post(ENTRIES, {
    type: "page",
    title: "About",
    slug: "about",
  })
  await openAdmin(page, `${PATH}/${entry.id}`)
  await expect(field(page, "Title")).toHaveValue("About")
  let fail = () => {}
  const isClosing = new Promise<void>((resolve) => (fail = resolve))
  await page.route(`**${ENTRIES}/${entry.id}/publish`, async (route) => {
    await isClosing
    await route.fulfill({ status: 500, json: {} })
  })

  await publishPage(page)
  await expect(progress(page)).toHaveText("Publishing…")
  await close(page)
  fail()

  await expect(alert(page)).toContainText("The page was not published.")
  await expect(button(page, "Try again")).toBeVisible()
  await expect(progress(page)).toHaveText("Saved")
  // Now it is known, so it can be closed.
  await close(page)
  await expect(editor(page)).toBeHidden()
})

/**
 * Holds the answer to a publish until the next click was handled, so that it is
 * there before the next render.
 */
const answerAfterClick = (page: Page) =>
  page.evaluate(() => {
    const send = window.fetch
    window.fetch = async (input, init) => {
      const response = await send(input, init)
      if (String(input).endsWith("/publish")) {
        const body = await response.text()
        response.text = async () => body
        response.json = async () => JSON.parse(body)
        await new Promise<void>((resolve) =>
          // After the editor's own listener, which starts to leave.
          window.addEventListener("click", () => resolve(), { once: true })
        )
      }
      return response
    }
  })

for (const { name, title, status, reason } of [
  { name: "is refused", title: "", status: 400, reason: "Add a title" },
  {
    name: "finds the login ended",
    title: "About",
    status: 401,
    reason: "Your login has ended.",
  },
]) {
  test(`closing just as a publish ${name} shows why`, async ({
    page,
    post,
  }) => {
    const { entry } = await post(ENTRIES, { type: "page", title, slug: "about" })
    await openAdmin(page, `${PATH}/${entry.id}`)
    await expect(field(page, "Address")).toHaveValue("/about")
    if (status === 401) {
      await page.route(`**${ENTRIES}/${entry.id}/publish`, (route) =>
        route.fulfill({ status, json: {} })
      )
    }
    await answerAfterClick(page)

    const answer = page.waitForResponse(/\/publish$/)
    await publishPage(page)
    expect((await answer).status()).toBe(status)
    await (await answer).finished()
    await expect(progress(page)).toHaveText("Publishing…")
    await close(page)

    await expect(progress(page)).toHaveText("Saved")
    // Longer than it takes to close, or to save again.
    await page.waitForTimeout(500)
    await expect(status === 400 ? problems(page) : alert(page)).toContainText(
      reason
    )
    await expect(page).toHaveURL(OWN_ADDRESS)
  })
}

test("closing waits for a publish, and stays when it is refused", async ({
  page,
  post,
}) => {
  const { entry } = await post(ENTRIES, { type: "page", slug: "about" })
  await openAdmin(page, `${PATH}/${entry.id}`)
  await expect(field(page, "Address")).toHaveValue("/about")
  const changes = await holdChanges(page)

  await publishPage(page)
  await close(page)
  await changes.letOneThrough()
  await expect(listed(page)).toHaveText(["Add a title"])

  await field(page, "Title").fill("About")
  await changes.letOneThrough()
  await expect(progress(page)).toHaveText("Saved")
  await publishPage(page)
  await close(page)
  await expect(editor(page)).toBeVisible()
  await changes.letOneThrough()
  await expect(editor(page)).toBeHidden()
  await expect(titles(page)).toHaveText(["About"])
  await expect(page.getByRole("row", { name: /About/ })).toContainText(
    "Published"
  )
})

test.describe("with a finger", () => {
  test.use({ hasTouch: true })

  test("on a phone, the button, its reason and the problems fit the screen", async ({
    page,
    post,
  }) => {
    const { entry } = await post(ENTRIES, {
      type: "page",
      title: "",
      slug: "about",
      blocks: [
        {
          type: "rich_text",
          fields: { content: richText("Since 1990") },
        },
        { type: "hero", fields: { button_label: "x".repeat(100) } },
      ],
    })
    await page.setViewportSize(PHONE)
    await openAdmin(page, `${PATH}/${entry.id}`)

    const fits = async (...parts: ReturnType<typeof publish>[]) => {
      for (const part of parts) {
        const box = (await part.boundingBox())!
        expect(box.x).toBeGreaterThanOrEqual(0)
        expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width)
      }
      const isScrolledSideways = await editor(page).evaluate((element) =>
        [element, ...element.querySelectorAll(".sfs-editor-body")].some(
          ({ scrollWidth, clientWidth }) => scrollWidth > clientWidth
        )
      )
      expect(isScrolledSideways).toBe(false)
    }

    await publishPage(page)
    await expect(listed(page)).toHaveCount(3)
    const links = await problems(page).getByRole("button").all()
    await fits(publish(page), problems(page), ...links)
    for (const target of [publish(page), tab(page, "Settings"), ...links]) {
      expect(await tapHeight(target)).toBeGreaterThanOrEqual(44)
    }

    await field(page, "Title").fill("A title that is too long for any phone")
    await links[1].click()
    await field(page, "Heading").fill("Hello")
    await field(page, "Button link").fill("/contact")
    await publishPage(page)
    await expect(progress(page)).toHaveText("Saved, published")
    // A finger gets the reason too, from the button itself.
    const reason = page.getByRole("tooltip")
    await expect(reason).toBeHidden()
    // Playwright takes a disabled button for one that nobody can touch.
    await publish(page).tap({ force: true })
    await expect(reason).toHaveText("Nothing has changed since the last publish.")
    await fits(publish(page), progress(page), tab(page, "Settings"))
  })
})
