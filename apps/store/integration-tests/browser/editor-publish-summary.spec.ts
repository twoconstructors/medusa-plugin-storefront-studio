/** What the editor says before a publish, and the languages that are switched there. */
import type { Page } from "@playwright/test"
import {
  addUser,
  alert,
  answerOf,
  button,
  changesDialog,
  editor,
  ENTRIES,
  expectLive,
  field,
  liveMessage,
  loseNextAnswer,
  OWN_ADDRESS,
  PATH,
  richText,
  summary,
  tab,
  tapHeight,
  toggle,
  watchChanges,
} from "./editor"
import { hero } from "./preview"
import {
  expect,
  openAdmin,
  PHONE,
  setLocales,
  test as base,
} from "./test"

const DE = "de-DE"
const LV = "lv-LV"
const ABOUT = { title: "About", slug: "about" }

const test = base.extend<{
  /** Creates a page, and gives back its draft with the page's id. */
  create: (draft: object) => Promise<any>
  /** Also publishes it. */
  createLive: (draft: object) => Promise<any>
  /** Saves another draft of a page that was saved once. */
  save: (id: string, draft: object) => Promise<void>
  /** Gives back the page as it is stored, once all is saved. */
  stored: (id: string) => Promise<any>
}>({
  create: async ({ post }, use) => {
    await use(async (draft) => {
      const { entry } = await post(ENTRIES, { type: "page", ...draft })
      return { ...entry.draft, id: entry.id }
    })
  },
  createLive: async ({ create, post }, use) => {
    await use(async (draft) => {
      const page = await create(draft)
      await post(`${ENTRIES}/${page.id}/publish`, { revision: 1 })
      return page
    })
  },
  save: async ({ post }, use) => {
    await use(async (id, draft) => {
      await post(`${ENTRIES}/${id}`, { revision: 1, ...draft })
    })
  },
  stored: async ({ page, get }, use) => {
    await use(async (id) => {
      await expect(page.locator(".sfs-editor-progress")).toHaveText("Saved")
      return (await get(`${ENTRIES}/${id}`)).entry
    })
  },
})

const publish = (page: Page) => button(page, "Publish")
const action = (page: Page, name: string) =>
  summary(page).getByRole("button", { name, exact: true })
const part = (page: Page, name: string | RegExp) =>
  summary(page).getByRole("region", { name })
const lines = (page: Page) => part(page, /^(Changes|This page goes live)/).getByRole("listitem")
const languageSwitch = (page: Page, name: string) =>
  part(page, "Languages").getByRole("switch", { name, exact: true })
const problems = (page: Page) =>
  editor(page).getByRole("region", { name: /^Fix \d+ things? to publish$/ })

async function openSummary(page: Page, id: string) {
  await openAdmin(page, `${PATH}/${id}`)
  await publish(page).click()
  await expect(summary(page)).toBeVisible()
}

const publishes = (sent: string[]) =>
  sent.filter((path) => path.endsWith("/publish"))

test("a first publish says that the page goes live, and waits for a click", async ({
  page,
  get,
}) => {
  await openAdmin(page, `${PATH}/create`)
  const sent = watchChanges(page)
  await field(page, "Title").pressSequentially("Contact")
  // Long before the pause that starts a save.
  await publish(page).focus()
  await page.keyboard.press("Enter")

  await expect(summary(page)).toHaveAccessibleName("Publish Contact")
  await expect(page).toHaveURL(OWN_ADDRESS)
  await expect(lines(page)).toHaveText([
    /^\/contact\s*Where visitors find it$/,
  ])
  // The store has no other languages, and there is no version yet to go back to.
  await expect(part(page, "Languages")).toHaveCount(0)
  await expect(summary(page)).toContainText(
    "Goes live in all sales channels at once."
  )
  await expect(summary(page)).not.toContainText("History")

  // The key that opened it does not publish as well.
  await expect(summary(page)).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(summary(page)).toBeVisible()
  expect(publishes(sent)).toHaveLength(0)

  for (const leave of [
    () => page.keyboard.press("Escape"),
    () => action(page, "Cancel").click(),
  ]) {
    await leave()
    await expect(summary(page)).toBeHidden()
    await expect(publish(page)).toBeFocused()
    await publish(page).click()
  }
  const { entries } = await get(ENTRIES)
  expect(entries).toMatchObject([
    { draft: { title: "Contact" }, status: "draft" },
  ])
  expect(publishes(sent)).toHaveLength(0)

  await action(page, "Publish").click()
  await expect(summary(page)).toBeHidden()
  await expectLive(page, "Contact")
  await expect(publish(page)).toBeFocused()
  expect(publishes(sent)).toHaveLength(1)
})

test.describe("with other languages", () => {
  test.beforeEach(({ get, post }) => setLocales(get, post, DE, LV))
  test.afterEach(({ get, post }) => setLocales(get, post))

  test("there is a line for each block and setting that is different", async ({
    page,
    createLive,
    save,
  }) => {
    const text = (value: string, original?: string) => ({ value, original })
    const live = await createLive({
      ...ABOUT,
      translations: { [DE]: { title: text("Über", "About") } },
      blocks: [
        {
          ...hero("Hello", { button_label: "Shop", button_link: "/shop" }),
          translations: {
            [DE]: {
              heading: text("Hallo", "Hello"),
              button_label: text("Laden", "Store"),
            },
          },
        },
        { type: "rich_text", fields: { content: richText("Since 1990") } },
        {
          type: "faq",
          fields: {
            heading: "Help",
            questions: [
              { fields: { question: "Why?", answer: "So." } },
              { fields: { question: "How?", answer: "Like so." } },
            ],
          },
        },
        { type: "call_to_action", fields: cta("Visit us") },
        { type: "call_to_action", fields: cta("Call us") },
      ],
    })
    const [first, since, faq, visit, call] = live.blocks
    const [why] = faq.fields.questions
    await save(live.id, {
      title: "About us",
      slug: "about-us",
      fields: { seo_description: "Who we are" },
      translations: { [DE]: { title: text("Über uns", "About us") } },
      blocks: [
        {
          ...first,
          fields: {
            ...first.fields,
            heading: "Hello there",
            text: "Welcome",
            button_link: "/all",
          },
          translations: {
            [DE]: {
              heading: text("Hallo zusammen", "Hello there"),
              // The same text, which was out of date.
              button_label: text("Laden", "Shop"),
            },
          },
        },
        // They changed places, which is one line and not two.
        { ...call, locales: [LV] },
        {
          ...faq,
          fields: {
            ...faq.fields,
            questions: [
              { ...why, fields: { ...why.fields, answer: "Because." } },
              { fields: { question: "When?", answer: "Now." } },
            ],
          },
        },
        visit,
        { ...hero("New"), locales: ["original"] },
      ],
    })
    await openSummary(page, live.id)

    await expect(part(page, /^Changes since today, \d\d:\d\d$/)).toBeVisible()
    await expect(lines(page)).toHaveText([
      /^Title\s*Changed$/,
      /^Address\s*Changed$/,
      /^Hero.*\s*Heading, text and button link changed$/,
      /^Call to action.*Call us.*\s*Shown in Latvian only$/,
      /^FAQ\s*Questions changed$/,
      /^Hero.*New.*\s*Added, shown in English only$/,
      /^Rich text\s*Removed$/,
      /^Order of the blocks\s*Changed$/,
      /^Search engines and sharing, Description\s*Changed$/,
      /^Title \(German\)\s*Changed$/,
      /^Hero.* \(German\)\s*Heading changed, button label marked as still correct$/,
    ])
    expect(since.type).toBe("rich_text")
    await expect(summary(page)).toContainText(
      "The version that is live now stays in History."
    )

    await action(page, "Publish").click()
    await expectLive(page, "About us")
    // The next one compares with this one.
    await field(page, "Title").fill("All about us")
    await publish(page).click()
    // It would lie on the buttons.
    await expect(liveMessage(page, "About us")).toHaveCount(0, { timeout: 2_000 })
    await expect(lines(page)).toHaveText([/^Title\s*Changed$/])
  })

  test("a language is switched only with the publish, and is one change to undo", async ({
    page,
    createLive,
    save,
    stored,
  }) => {
    const german = { [DE]: { title: { value: "Über", original: "About" } } }
    const { id } = await createLive({ ...ABOUT, translations: german })
    await save(id, { ...ABOUT, slug: "about-us", translations: german })
    await openSummary(page, id)
    const rows = part(page, "Languages").getByRole("listitem")
    await expect(rows).toHaveText([
      /^English\s*Original\s*Always live$/,
      /^German\s*1 text translated$/,
      /^Latvian\s*Not started, so every text shows in English$/,
    ])
    await expect(part(page, "Languages")).toContainText(
      "A language you turn off gets “page not found”. You can turn it on later."
    )
    await expect(languageSwitch(page, "German")).toBeChecked()
    await expect(languageSwitch(page, "German")).toHaveAccessibleDescription(
      "1 text translated"
    )
    const sent = watchChanges(page)

    await languageSwitch(page, "German").click()
    // All of its row can be clicked.
    await rows.last().getByText("Latvian").click()
    await expect(languageSwitch(page, "German")).not.toBeChecked()
    await expect(rows.nth(1)).toHaveText(
      /^German\s*1 text translated\. Switched off\.$/
    )
    await expect(rows.nth(2)).toHaveText(
      /^Latvian\s*Not started, so every text would show in English\. Switched off\.$/
    )
    // They are not in the list as well.
    await expect(lines(page)).toHaveText([/^Address\s*Changed$/])

    await action(page, "Cancel").click()
    await tab(page, "Settings").click()
    /** Of the language that the form is in. */
    const settingIn = async (language: string) => {
      await editor(page).getByRole("combobox", { name: "Language" }).click()
      await page.getByRole("option", { name: new RegExp(`^${language}`) }).click()
      return editor(page).getByRole("switch", {
        name: `Show this page in ${language}`,
      })
    }
    await expect(await settingIn("German")).toBeChecked()
    await expect(button(page, "Undo")).toBeDisabled()
    expect((await stored(id)).draft).toMatchObject({ revision: 2 })
    expect(sent).toEqual([])

    // The next time, it starts from the draft again.
    await publish(page).click()
    await expect(languageSwitch(page, "German")).toBeChecked()
    await languageSwitch(page, "German").click()
    await languageSwitch(page, "Latvian").click()
    await action(page, "Publish").click()
    await expectLive(page, "About")
    const { draft, status } = await stored(id)
    expect(status).toBe("published")
    expect(draft.translations).toMatchObject({
      [DE]: { is_enabled: false },
      [LV]: { is_enabled: false },
    })
    // One save with both of them.
    expect(sent).toHaveLength(2)
    await expect(await settingIn("Latvian")).not.toBeChecked()
    await expect(await settingIn("German")).not.toBeChecked()

    await button(page, "Undo").click()
    await expect(await settingIn("Latvian")).toBeChecked()
    await expect(await settingIn("German")).toBeChecked()
    await expect(button(page, "Undo")).toBeDisabled()
    await publish(page).click()
    await expect(rows.nth(1)).toHaveText(/Switched on\.$/)
    await expect(part(page, /^Changes/)).toContainText(
      "Only the languages below are different."
    )
    // Back to what is live, and there is nothing left.
    await languageSwitch(page, "German").click()
    await languageSwitch(page, "Latvian").click()
    await expect(part(page, /^Changes/)).toContainText(
      "Nothing is different from the live version."
    )
  })

  test("a homepage says what a language shows that is off", async ({
    page,
    post,
    createLive,
    save,
  }) => {
    const { id } = await createLive({ title: "Home", slug: "home" })
    await post("/admin/content/placements", {
      role: "homepage",
      entry_id: id,
      sales_channel_id: null,
    })
    await save(id, { title: "Welcome", slug: "home" })
    await openSummary(page, id)
    await expect(part(page, "Languages")).toContainText(
      "This is a homepage, so a language you turn off shows the English page until it’s ready."
    )
    await expect(part(page, "Languages")).not.toContainText("page not found")
  })

  test("a language that is out of date is told, and one without texts", async ({
    page,
    create,
  }) => {
    const { id } = await create({
      ...ABOUT,
      translations: { [DE]: { title: { value: "Über", original: "Us" } } },
    })
    await openSummary(page, id)
    await expect(languageSwitch(page, "German")).toHaveAccessibleDescription(
      "1 text translated. 1 out of date."
    )

    // A page without a title has none either.
    const empty = await create({ slug: "empty" })
    await page.goto(`/app${PATH}/${empty.id}`)
    await publish(page).click()
    await expect(languageSwitch(page, "German")).toHaveAccessibleDescription(
      "No texts to translate yet"
    )
  })

  test("someone else's save while it is open stops the publish, and keeps the switch to copy", async ({
    page,
    request,
    createLive,
    save,
    get,
  }) => {
    const { id } = await createLive(ABOUT)
    await save(id, { ...ABOUT, title: "About us" })
    await openSummary(page, id)
    await languageSwitch(page, "German").click()
    await answerOf(
      request.post(`${ENTRIES}/${id}`, {
        data: { revision: 2, title: "Theirs", slug: "about" },
        headers: await addUser(request, "Jane", "Doe"),
      })
    )

    await action(page, "Publish").click()

    await expect(changesDialog(page)).toHaveAccessibleName(
      "Jane Doe saved this page while you were editing"
    )
    await expect(summary(page)).toBeHidden()
    await expect(changesDialog(page).getByRole("listitem")).toHaveText([
      /^Translations \(German\)\s*Switched off$/,
    ])
    await changesDialog(page)
      .getByRole("button", { name: "Load Jane Doe’s version" })
      .click()
    await expect(field(page, "Title")).toHaveValue("Theirs")
    expect((await get(`${ENTRIES}/${id}`)).entry).toMatchObject({
      status: "changed",
      draft: { title: "Theirs" },
      live: { title: "About" },
    })
  })
})

test("a page in some channels names them, also one that is gone", async ({
  page,
  post,
  sql,
  create,
}) => {
  const ids: string[] = []
  for (const name of ["Shop", "Wholesale", "Outlet"]) {
    const { sales_channel } = await post("/admin/sales-channels", { name })
    ids.push(sales_channel.id)
  }
  const some = await create({ ...ABOUT, sales_channel_ids: ids })
  const none = await create({ ...ABOUT, sales_channel_ids: [] })
  await openSummary(page, some.id)
  await expect(summary(page)).toContainText(
    "Goes live in Shop, Wholesale and Outlet at once."
  )

  await sql("delete from sales_channel where id = $1", [ids[2]])
  await page.reload()
  await publish(page).click()
  await expect(summary(page)).toContainText(
    "Goes live in Shop, Wholesale and Deleted sales channel at once."
  )

  await page.goto(`/app${PATH}/${none.id}`)
  await publish(page).click()
  await expect(summary(page)).toContainText("No sales channel is chosen.")
  await expect(summary(page)).not.toContainText("Goes live in")
})

test("a refused publish closes it, and lists the problems in the form", async ({
  page,
  create,
}) => {
  const { id } = await create({ slug: "about", blocks: [hero("")] })
  await openSummary(page, id)
  await expect(summary(page)).toHaveAccessibleName("Publish Untitled page")

  await action(page, "Publish").click()

  await expect(problems(page)).toBeFocused()
  await expect(summary(page)).toBeHidden()
  await expect(problems(page).getByRole("listitem")).toHaveText([
    "Add a title",
    "Hero: add a heading",
  ])
  await problems(page).getByRole("button", { name: /a heading$/ }).click()
  await expect(field(page, "Heading")).toBeFocused()
})

test("it does not open while something cannot be saved", async ({
  page,
  context,
  createLive,
}) => {
  const { id } = await createLive(ABOUT)
  await openAdmin(page, `${PATH}/${id}`)
  await tab(page, "Settings").click()
  await field(page, "Address").fill("über uns")
  // Refused by the save that the button itself starts.
  await publish(page).click()
  await expect(field(page, "Address")).toHaveAccessibleDescription(
    /^Use only lower-case/
  )
  await expect(publish(page)).toHaveAccessibleDescription(
    "A value has an error and is not saved. Correct it first."
  )
  await expect(summary(page)).toHaveCount(0)

  await field(page, "Address").fill("about-us")
  await expect(publish(page)).toBeEnabled()
  await context.setOffline(true)
  await field(page, "Address").fill("us")
  await publish(page).click()
  await expect(publish(page)).toHaveAccessibleDescription(
    "Your last changes are not saved."
  )
  await expect(summary(page)).toHaveCount(0)
  await context.setOffline(false)
})

test("without the live version, it says so and still publishes", async ({
  page,
  createLive,
  save,
}) => {
  const { id } = await createLive(ABOUT)
  await save(id, { ...ABOUT, title: "About us" })
  let isDown = true
  let answer = () => {}
  const isWaiting = new Promise<void>((resolve) => (answer = resolve))
  await page.route(`**${ENTRIES}/${id}/versions/*`, async (route) => {
    await isWaiting
    await (isDown ? route.fulfill({ status: 500, json: {} }) : route.fallback())
  })
  await openSummary(page, id)
  await expect(part(page, "Changes").getByRole("status")).toHaveText(
    "Loading the live version"
  )
  await expect(action(page, "Publish")).toBeEnabled()
  answer()
  await expect(part(page, "Changes").getByRole("alert")).toContainText(
    "The live version could not be loaded, so what is different isn’t shown. You can still publish."
  )
  await expect(lines(page)).toHaveCount(0)

  isDown = false
  await action(page, "Try again").click()
  await expect(lines(page)).toHaveText([/^Title\s*Changed$/])

  // Not the one of before, which could be another by now.
  isDown = true
  await action(page, "Cancel").click()
  await publish(page).click()
  await expect(part(page, "Changes").getByRole("alert")).toBeVisible()
  await action(page, "Publish").click()
  await expectLive(page, "About us")
})

test("after a publish that is not live, the summary shows what was typed since", async ({
  page,
  createLive,
  save,
  stored,
}) => {
  const { id, blocks } = await createLive({ ...ABOUT, blocks: [hero("Hello")] })
  await save(id, { ...ABOUT, title: "About us", blocks })
  await openSummary(page, id)
  await expect(lines(page)).toHaveText([/^Title\s*Changed$/])
  const sent = watchChanges(page)
  // The publish never arrives, which nobody can find out for a while.
  let isDown = true
  await page.route(`**${ENTRIES}/${id}/publish`, (route) =>
    route.abort("connectionreset")
  )
  await page.route(`**${ENTRIES}/${id}`, (route) =>
    isDown ? route.abort() : route.fallback()
  )
  await action(page, "Publish").click()
  await expect(alert(page)).toContainText("The page may be published already")

  await toggle(page, "Hero: Hello").click()
  await field(page, "Heading").fill("Typed since")
  await expect(alert(page)).toContainText("Your changes are not saved.")
  isDown = false
  await button(page, "Try again").click()
  await expect(alert(page)).toContainText("The page was not published.")
  expect((await stored(id)).status).toBe("changed")

  await button(page, "Try again").click()
  await expect(lines(page)).toHaveText([
    /^Title\s*Changed$/,
    /^Hero.*\s*Heading changed$/,
  ])
  expect(publishes(sent)).toHaveLength(1)
  await action(page, "Cancel").click()
  await expect(publish(page)).toBeFocused()
  expect(await stored(id)).toMatchObject({
    status: "changed",
    live: { title: "About" },
  })

  await page.unroute(`**${ENTRIES}/${id}/publish`)
  await publish(page).click()
  await action(page, "Publish").click()
  await expectLive(page, "About us")
  expect(publishes(sent)).toHaveLength(2)
})

test("trying again after a lost answer finds out that the page is live, without a summary", async ({
  page,
  create,
}) => {
  const { id } = await create(ABOUT)
  await openSummary(page, id)
  const sent = watchChanges(page)
  await loseNextAnswer(page)
  let isDown = true
  await page.route(`**${ENTRIES}/${id}`, (route) =>
    isDown ? route.abort() : route.fallback()
  )
  await action(page, "Publish").click()
  await expect(alert(page)).toContainText("The page may be published already")

  // Still nobody knows, so there is nothing to look at yet.
  await button(page, "Try again").click()
  await expect(publish(page)).toBeFocused()
  await expect(alert(page)).toContainText("The page may be published already")
  await expect(summary(page)).toHaveCount(0)

  isDown = false
  await button(page, "Try again").click()
  await expectLive(page, "About")
  await expect(alert(page)).toBeHidden()
  await expect(summary(page)).toHaveCount(0)
  await expect(publish(page)).toBeFocused()
  expect(publishes(sent)).toHaveLength(1)
})

test("channels that are ticked again are not a change", async ({
  page,
  post,
  createLive,
  save,
}) => {
  const ids: string[] = []
  for (const name of ["Shop", "Wholesale"]) {
    const { sales_channel } = await post("/admin/sales-channels", { name })
    ids.push(sales_channel.id)
  }
  const { id } = await createLive({ ...ABOUT, sales_channel_ids: ids })
  await save(id, { ...ABOUT, title: "About us", sales_channel_ids: ids })
  await openAdmin(page, `${PATH}/${id}`)
  await tab(page, "Settings").click()
  const shop = editor(page).getByRole("checkbox", { name: "Shop" })
  const progress = page.locator(".sfs-editor-progress")
  for (const isTicked of [false, true]) {
    await shop.click()
    await expect(shop).toBeChecked({ checked: isTicked })
    await expect(progress).toHaveText("Saved")
  }

  await publish(page).click()

  await expect(lines(page)).toHaveText([/^Title\s*Changed$/])
})

test.describe("on a phone", () => {
  test.use({ hasTouch: true, viewport: PHONE })
  test.beforeEach(({ get, post }) => setLocales(get, post, DE, LV))
  test.afterEach(({ get, post }) => setLocales(get, post))

  test("a save that fails on a live page leads from the preview to the reason", async ({
    page,
    createLive,
  }) => {
    const { id } = await createLive(ABOUT)
    await openAdmin(page, `${PATH}/${id}`)
    await expect(field(page, "Title")).toHaveValue("About")
    let fail = () => {}
    const isClicked = new Promise<void>((resolve) => (fail = resolve))
    await page.route(`**${ENTRIES}/${id}`, async (route) => {
      if (route.request().method() === "GET") {
        await route.fallback()
        return
      }
      await isClicked
      await route.abort("connectionreset")
    })
    await field(page, "Title").fill("About us")
    await tab(page, "Preview").click()
    await expect(tab(page, "Preview")).toHaveAttribute("aria-selected", "true")

    await publish(page).click()
    fail()

    await expect(tab(page, "Edit")).toHaveAttribute("aria-selected", "true")
    await expect(alert(page)).toContainText("Your changes are not saved.")
    await expect(alert(page)).toBeInViewport()
    await expect(summary(page)).toHaveCount(0)
  })

  test("it fits, and a finger can hit all of it", async ({
    page,
    createLive,
    save,
  }) => {
    const { id, blocks } = await createLive({
      ...ABOUT,
      blocks: Array.from({ length: 12 }, (_, n) => hero(`Part ${n}`)),
    })
    const title = `About${"x".repeat(80)}`
    await save(id, {
      title,
      slug: "about",
      blocks: blocks.map((block: any, n: number) => ({
        ...block,
        fields: { ...block.fields, heading: `${n} ${"y".repeat(80)}` },
      })),
    })
    await openSummary(page, id)
    await expect(lines(page)).toHaveCount(13)

    // Once it has slid in.
    const tooWide = () =>
      summary(page).evaluate((element) =>
        [element, ...element.querySelectorAll("*")]
          .filter(
            (one) =>
              one.getBoundingClientRect().right > window.innerWidth ||
              (one.scrollWidth > one.clientWidth &&
                getComputedStyle(one).overflowX === "auto")
          )
          .map(({ outerHTML }) => outerHTML.slice(0, 200))
      )
    await expect.poll(tooWide).toEqual([])
    // The list scrolls, and the buttons are always there.
    await expect(action(page, "Publish")).toBeInViewport()
    for (const target of [
      action(page, "Cancel"),
      action(page, "Publish"),
      part(page, "Languages").getByRole("listitem").last().locator("label"),
    ]) {
      expect(await tapHeight(target)).toBeGreaterThanOrEqual(44)
    }
    await languageSwitch(page, "German").tap()
    await action(page, "Publish").tap()
    await expect(
      editor(page).getByRole("status").filter({ hasText: "Saved, published" })
    ).toBeVisible()
  })
})

function cta(heading: string) {
  return { heading, button_label: "Go", button_link: "/go" }
}
