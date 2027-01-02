import type { Page } from "@playwright/test"
import {
  addUser,
  alert,
  answerOf,
  button,
  changesDialog,
  editor,
  ENTRIES,
  field,
  OWN_ADDRESS,
  PATH,
  progress,
  richText,
  tab,
  tapHeight,
  toggle,
} from "./editor"
import { hero, paragraph, textBlock } from "./preview"
import {
  expect,
  openAdmin,
  PHONE,
  setLocales,
  test as base,
} from "./test"

const DE = "de-DE"

const test = base.extend<{
  /** Creates a page with a Hero and a text, and gives back its id. */
  create: (draft?: object) => Promise<string>
  /** Gives back the draft that is stored. */
  draftOf: (id: string) => Promise<any>
}>({
  create: async ({ post }, use) => {
    await use(async (draft) => {
      const { entry } = await post(ENTRIES, {
        type: "page",
        title: "About us",
        slug: "about-us",
        blocks: [
          hero("Hello", {
            text: "Come in",
            button_label: "Shop",
            button_link: "/shop",
          }),
          textBlock(paragraph("Our story")),
        ],
        ...draft,
      })
      return entry.id
    })
  },
  draftOf: async ({ get }, use) => {
    await use(async (id) => (await get(`${ENTRIES}/${id}`)).entry.draft)
  },
})

const selector = (page: Page) =>
  editor(page).getByRole("combobox", { name: "Language" })
const option = (page: Page, name: string | RegExp) =>
  page.getByRole("option", { name })
async function choose(page: Page, name: string | RegExp) {
  await selector(page).click()
  await option(page, name).click()
}
const summary = (page: Page) =>
  editor(page).getByRole("region", { name: /^Translation into/ })
/** A field with its original and its mark. */
const place = (page: Page, path: string) =>
  editor(page).locator(`[data-path$="${path}"]`)
const headings = (page: Page) =>
  editor(page).frameLocator("iframe").getByRole("heading")
/** The one of the rich text. The Hero has a text too. */
const story = (page: Page) => place(page, ".content").getByRole("textbox")
const next = (page: Page) => button(page, "Next missing")

test.describe("with other languages", () => {
  test.beforeEach(({ get, post }) => setLocales(get, post, DE, "lv-LV"))
  test.afterEach(({ get, post }) => setLocales(get, post))

  test("a text, a longer one, a rich text and a link are translated", async ({
    page,
    create,
    draftOf,
  }) => {
    const id = await create()
    await openAdmin(page, `${PATH}/${id}`)
    await expect(selector(page)).toHaveText("Original (English)")
    await selector(page).click()
    await expect(page.getByRole("option")).toHaveText([
      "Original (English)",
      /^German\s*5 missing$/,
      /^Latvian\s*5 missing$/,
    ])
    await option(page, /^German/).click()
    await expect(selector(page)).toHaveText("German")
    await expect(summary(page)).toContainText("0 of 5 texts translated")
    await expect(summary(page)).toContainText("Missing texts show in English.")

    // Only the original has these.
    await expect(button(page, "Add block")).toHaveCount(0)
    await expect(
      editor(page).getByRole("button", { name: /actions$/ })
    ).toHaveCount(0)
    await expect(field(page, "Address")).toHaveCount(0)

    const title = place(page, `translations.${DE}.title`)
    await expect(title).toContainText("English: About us")
    await expect(title).toContainText("Missing")
    await field(page, "Title").fill("Über uns")
    await expect(title).toContainText("Translated")
    await expect(title).not.toContainText("Missing")

    await toggle(page, "Hero: Hello").click()
    await field(page, "Heading").fill("Hallo")
    await field(page, "Text").first().fill("Kommt herein")
    await field(page, "Button label").fill("Laden")
    await expect(editor(page)).toContainText("/shop, same as in English")
    await button(page, "Change Button link").click()
    await expect(field(page, "Button link")).toBeFocused()
    await expect(field(page, "Button link")).toHaveValue("")
    await page.keyboard.type("/laden")
    // The bar has the text of the language too.
    await toggle(page, "Hero: Hallo").click()
    await expect(
      editor(page).getByRole("listitem").filter({ hasText: "Hero" })
    ).toContainText("Translated")

    await toggle(page, "Rich text: Our story").click()
    await expect(place(page, ".content")).toContainText("English: Our story")
    await story(page).fill("Unsere Geschichte")
    await expect(summary(page)).toContainText("5 of 5 texts translated")
    await expect(next(page)).toBeDisabled()
    await expect(progress(page)).toHaveText("Saved")

    const { title: original, translations, blocks } = await draftOf(id)
    expect(original).toBe("About us")
    expect(translations[DE].title).toEqual({
      value: "Über uns",
      original: "About us",
    })
    expect(blocks[0].fields.heading).toBe("Hello")
    expect(blocks[0].translations[DE]).toEqual({
      heading: { value: "Hallo", original: "Hello" },
      text: { value: "Kommt herein", original: "Come in" },
      button_label: { value: "Laden", original: "Shop" },
      button_link: { value: "/laden", original: "/shop" },
    })
    expect(blocks[1].translations[DE].content).toEqual({
      value: richText("Unsere Geschichte"),
      original: richText("Our story"),
    })

    // The other language and the original are as they were.
    await selector(page).click()
    await expect(option(page, /^German/)).toHaveText(/Translated$/)
    await option(page, /^Latvian/).click()
    await expect(field(page, "Title")).toHaveValue("")
    await choose(page, "Original")
    await expect(field(page, "Title")).toHaveValue("About us")
    await expect(button(page, "Add block")).toBeVisible()

    // An emptied one is missing again, and an emptied link is the original's.
    await choose(page, /^German/)
    await field(page, "Title").fill("")
    await toggle(page, "Hero: Hallo").click()
    await field(page, "Button link").fill("")
    await expect(progress(page)).toHaveText("Saved")
    const emptied = await draftOf(id)
    expect(emptied.translations[DE]).not.toHaveProperty("title")
    expect(emptied.blocks[0].translations[DE]).not.toHaveProperty("button_link")
    await toggle(page, "Hero: Hallo").click()
    await toggle(page, "Hero: Hallo").click()
    await expect(button(page, "Change Button link")).toBeVisible()
  })

  test("a translation is out of date when its original changes", async ({
    page,
    create,
    draftOf,
  }) => {
    const id = await create({
      translations: { [DE]: { title: { value: "Über uns" } } },
      blocks: [
        {
          ...hero("Hello"),
          translations: { [DE]: { heading: { value: "Hallo" } } },
        },
      ],
    })
    await openAdmin(page, `${PATH}/${id}`)
    await field(page, "Title").fill("About")
    await toggle(page, "Hero: Hello").click()
    await field(page, "Heading").fill("Welcome")
    await toggle(page, "Hero: Welcome").click()
    await selector(page).click()
    await expect(option(page, /^German/)).toHaveText(/2 out of date$/)
    await option(page, /^German/).click()

    await expect(summary(page)).toContainText(
      "2 of 2 texts translated, 2 out of date"
    )
    const title = place(page, `translations.${DE}.title`)
    await expect(title).toContainText("Out of date")
    await expect(title).toContainText("English: About (was “About us”)")
    await button(page, "Still correct: Title").click()
    await expect(field(page, "Title")).toBeFocused()
    await expect(field(page, "Title")).toHaveValue("Über uns")
    await expect(title).toContainText("Translated")
    await expect(title).not.toContainText("About us")

    // Typing does the same.
    await expect(
      editor(page).getByRole("listitem").filter({ hasText: "Hero" })
    ).toContainText("1 out of date")
    await toggle(page, "Hero: Hallo").click()
    await field(page, "Heading").fill("Willkommen")
    await expect(button(page, "Still correct: Heading")).toHaveCount(0)
    await expect(progress(page)).toHaveText("Saved")
    const { translations, blocks } = await draftOf(id)
    expect(translations[DE].title).toEqual({
      value: "Über uns",
      original: "About",
    })
    expect(blocks[0].translations[DE].heading).toEqual({
      value: "Willkommen",
      original: "Welcome",
    })
  })

  test("the next missing text is found also in a closed block and in Settings", async ({
    page,
    create,
  }) => {
    const id = await create({
      fields: { seo_title: "All about us" },
      translations: { [DE]: { title: { value: "Über uns" } } },
      blocks: [
        { ...hero("Only here"), locales: ["original"] },
        hero("Hello"),
        textBlock(paragraph("Our story")),
      ],
    })
    await openAdmin(page, `${PATH}/${id}`)
    await choose(page, /^German/)
    await expect(summary(page)).toContainText("1 of 4 texts translated")
    await expect(
      editor(page).getByRole("listitem").filter({ hasText: "Only here" })
    ).toContainText("Not shown in German")

    await next(page).click()
    await expect(field(page, "Heading")).toBeFocused()
    await expect(toggle(page, "Hero: Hello")).toHaveAttribute(
      "aria-expanded",
      "true"
    )
    await next(page).click()
    await expect(story(page)).toBeFocused()
    await next(page).click()
    await expect(tab(page, "Settings")).toHaveAttribute("aria-selected", "true")
    await expect(field(page, "Title")).toBeFocused()
    await page.keyboard.type("Alles über uns")
    // Nothing of the original, such as "Hide from search engines".
    await expect(field(page, "Title")).toHaveCount(1)
    await expect(editor(page).getByRole("switch")).toHaveCount(1)

    // From the top again, and past the one that is translated now.
    await next(page).click()
    await expect(field(page, "Heading")).toBeFocused()
    await page.keyboard.type("Hallo")
    await next(page).click()
    await expect(story(page)).toBeFocused()
    await page.keyboard.type("Geschichte")
    await expect(summary(page)).toContainText("4 of 4 texts translated")
    await expect(next(page)).toBeDisabled()
    // The last click scrolled it away from under the mouse.
    await page.mouse.move(0, 0)
    await next(page).hover()
    await expect(page.getByRole("tooltip")).toHaveText("No text is missing.")

    await toggle(page, "Hero: Only here").click()
    await expect(editor(page)).toContainText(
      "This block isn’t shown in German, so its texts don’t count."
    )
  })

  test("a refused link stays, and the language says where it is", async ({
    page,
    create,
    draftOf,
  }) => {
    const id = await create()
    await openAdmin(page, `${PATH}/${id}`)
    await choose(page, /^German/)
    await toggle(page, "Hero: Hello").click()
    await button(page, "Change Button link").click()
    await page.keyboard.type("laden")
    await field(page, "Title").fill("Über uns")

    await expect(progress(page)).toHaveText("Not everything is saved")
    await expect(place(page, ".button_link")).toContainText(
      "Start the link with https://"
    )
    const { translations, blocks } = await draftOf(id)
    expect(translations[DE].title.value).toBe("Über uns")
    expect(blocks[0].translations[DE]?.button_link).toBeUndefined()

    await choose(page, "Original")
    await expect(field(page, "Button link")).toHaveValue("/shop")
    await selector(page).click()
    await expect(option(page, /^German/)).toHaveText(/Not saved$/)
    await option(page, /^German/).click()
    await expect(field(page, "Button link")).toHaveValue("laden")
    await field(page, "Button link").fill("/laden")
    await expect(progress(page)).toHaveText("Saved")
    await expect(alert(page)).toHaveCount(0)
  })

  test("a translation that someone else was faster with can be copied", async ({
    page,
    request,
    create,
  }) => {
    const id = await create()
    await openAdmin(page, `${PATH}/${id}`)
    await choose(page, /^German/)
    await expect(field(page, "Title")).toHaveValue("")
    await answerOf(
      request.post(`${ENTRIES}/${id}`, {
        data: {
          revision: 1,
          title: "About us",
          slug: "about-us",
          translations: { [DE]: { title: { value: "Wir" } } },
        },
        headers: await addUser(request, "Jane", "Doe"),
      })
    )
    await field(page, "Title").fill("Über uns")

    const dialog = changesDialog(page)
    await expect(dialog.getByRole("listitem")).toHaveText([
      /^Title \(German\)\s*Über uns/,
    ])
    await dialog.getByRole("button", { name: /^Load/ }).click()
    await expect(dialog).toBeHidden()
    await expect(selector(page)).toHaveText("German")
    await expect(field(page, "Title")).toHaveValue("Wir")
    await field(page, "Title").fill("Wir alle")
    await expect(progress(page)).toHaveText("Saved")
  })

  test("the preview is in the language, also with a new token", async ({
    page,
    context,
    create,
  }) => {
    const id = await create({
      blocks: [
        {
          ...hero("Hello"),
          translations: { [DE]: { heading: { value: "Hallo" } } },
        },
        hero("Untranslated"),
        { ...hero("Not in German"), locales: ["original", "lv-LV"] },
      ],
    })
    await page.clock.install()
    await openAdmin(page, `${PATH}/${id}`)
    await expect(headings(page)).toHaveText([
      "Hello",
      "Untranslated",
      "Not in German",
    ])
    const address = await editor(page)
      .locator(".sfs-preview-address")
      .textContent()

    await choose(page, /^German/)
    await expect(headings(page)).toHaveText(["Hallo", "Untranslated"])
    await expect(editor(page).locator(".sfs-preview-address")).toHaveText(
      address!
    )
    await toggle(page, "Hero: Hallo").click()
    await field(page, "Heading").fill("Guten Tag")
    await expect(headings(page)).toHaveText(["Guten Tag", "Untranslated"])

    const frame = (await (
      await editor(page).locator("iframe").elementHandle()
    )!.contentFrame())!
    const first = frame.url()
    await page.clock.fastForward("09:00")
    await page.clock.fastForward("02:00")
    await expect.poll(() => frame.url()).not.toBe(first)
    expect(new URL(frame.url()).searchParams.get("locale")).toBe(DE)
    await field(page, "Heading").fill("Servus")
    await expect(headings(page)).toHaveText(["Servus", "Untranslated"])

    const [opened] = await Promise.all([
      context.waitForEvent("page"),
      button(page, "Open preview in a new tab").click(),
    ])
    await expect(opened.getByRole("heading")).toHaveText([
      "Servus",
      "Untranslated",
    ])
    await opened.close()

    await choose(page, "Original")
    await expect(headings(page)).toHaveText([
      "Hello",
      "Untranslated",
      "Not in German",
    ])
  })

  test("a new page can be translated at once", async ({ page, draftOf }) => {
    await openAdmin(page, `${PATH}/create`)
    await choose(page, /^German/)
    await expect(summary(page)).toContainText("No texts to translate yet")
    await expect(editor(page)).toContainText("Empty in English")
    await choose(page, "Original")
    await field(page, "Title").fill("Contact")
    await choose(page, /^German/)
    await field(page, "Title").fill("Kontakt")
    await expect(progress(page)).toHaveText("Saved")
    await expect(page).toHaveURL(OWN_ADDRESS)
    // It is the same editor, still in the language.
    await expect(selector(page)).toHaveText("German")
    await expect(field(page, "Title")).toHaveValue("Kontakt")

    const { title, slug, translations } = await draftOf(
      page.url().split("/").at(-1)!
    )
    expect({ title, slug }).toEqual({ title: "Contact", slug: "contact" })
    expect(translations[DE].title).toEqual({
      value: "Kontakt",
      original: "Contact",
    })
  })

  test("languages that could not be loaded can be loaded again", async ({
    page,
    create,
  }) => {
    const LANGUAGES = "**/admin/content/languages"
    await page.route(LANGUAGES, (route) => route.abort())
    const id = await create()
    await openAdmin(page, `${PATH}/${id}`)
    const load = button(page, "Load languages")
    // The dashboard tries a few times by itself first.
    await expect(load).toBeVisible({ timeout: 20_000 })
    await page.unroute(LANGUAGES)
    await load.click()
    await expect(selector(page)).toHaveText("Original (English)")
  })

  test("the closed list gives the focus back, but takes it from no field", async ({
    page,
    create,
  }) => {
    const id = await create()
    await openAdmin(page, `${PATH}/${id}`)
    await choose(page, "Original")
    await expect(selector(page)).toBeFocused()

    await choose(page, /^German/)
    // The list is still closing.
    await field(page, "Title").focus()
    await expect(page.getByRole("listbox")).toHaveCount(0)
    // It gives the focus back in a timer that was set before this one.
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 50)))
    await expect(field(page, "Title")).toBeFocused()
    await page.keyboard.type("Über uns")
    await expect(field(page, "Title")).toHaveValue("Über uns")
    await expect(selector(page)).toHaveText("German")
  })

  test("on a phone, it can be done with a finger", async ({ page, create }) => {
    const id = await create()
    await page.setViewportSize(PHONE)
    await openAdmin(page, `${PATH}/${id}`)
    const box = (await selector(page).boundingBox())!
    expect(box.width).toBe(44)
    expect(await tapHeight(selector(page))).toBeGreaterThanOrEqual(44)

    await choose(page, /^German/)
    await next(page).click()
    await expect(field(page, "Title")).toBeFocused()
    await page.keyboard.type("Über uns")
    await next(page).click()
    await expect(field(page, "Heading")).toBeFocused()
    for (const target of [next(page), button(page, "Change Button link")]) {
      await target.scrollIntoViewIfNeeded()
      expect(await tapHeight(target)).toBeGreaterThanOrEqual(44)
    }
    expect(
      await editor(page).evaluate(
        ({ scrollWidth, clientWidth }) => scrollWidth > clientWidth
      )
    ).toBe(false)
    await tab(page, "Preview").click()
    await expect(headings(page)).toHaveText("Hello")
  })
})

test("a store without other languages has nothing to choose", async ({
  page,
  create,
}) => {
  const answered = page.waitForResponse("**/admin/content/languages")
  const id = await create()
  await openAdmin(page, `${PATH}/${id}`)
  await answered
  await expect(field(page, "Title")).toHaveValue("About us")
  await expect(selector(page)).toHaveCount(0)
  await expect(button(page, "Load languages")).toHaveCount(0)
})
