import type { Page } from "@playwright/test"
import {
  addUser,
  answerOf,
  button,
  changesDialog,
  editor,
  ENTRIES,
  expectLive,
  field,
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
const LV = "lv-LV"

/** The tables whose texts Medusa shows in its own screen. */
type Row = "entry" | "page" | "hero" | "rich_text"

const test = base.extend<{
  /** Publishes a page with a Hero and a text, each in German, and gives its id. */
  createLive: (draft?: object) => Promise<string>
  /** Gives back the draft that is stored. */
  draftOf: (id: string) => Promise<any>
  /** Changes texts of a page's row as Medusa's own screen does. */
  editInMedusa: (
    id: string,
    row: Row,
    texts: Record<string, string>,
    locale?: string
  ) => Promise<void>
  /** What visitors get in a language: the title, and the fields of each block. */
  visit: (locale: string) => Promise<{ title: string; blocks: any[] }>
}>({
  createLive: async ({ post }, use) => {
    await use(async (draft) => {
      const { entry } = await post(ENTRIES, {
        type: "page",
        title: "About us",
        slug: "about-us",
        translations: { [DE]: { title: { value: "Über uns" } } },
        blocks: [
          {
            ...hero("Hello", { button_label: "Shop", button_link: "/shop" }),
            translations: { [DE]: { heading: { value: "Hallo" } } },
          },
          {
            ...textBlock(paragraph("Our story")),
            translations: { [DE]: { content: { value: richText("Geschichte") } } },
          },
        ],
        ...draft,
      })
      await post(`${ENTRIES}/${entry.id}/publish`, { revision: 1 })
      return entry.id
    })
  },
  draftOf: async ({ get }, use) => {
    await use(async (id) => (await get(`${ENTRIES}/${id}`)).entry.draft)
  },
  editInMedusa: async ({ get, post, sql, draftOf }, use) => {
    await use(async (id, row, texts, locale = DE) => {
      const ids: Record<Row, () => Promise<string>> = {
        entry: async () => id,
        page: async () =>
          (
            await sql(
              "select id from storefront_studio_page where entry_id = $1",
              [id]
            )
          )[0].id,
        hero: async () => (await draftOf(id)).blocks[0].id,
        rich_text: async () => (await draftOf(id)).blocks[1].id,
      }
      const reference_id = await ids[row]()
      const { translations } = await get(
        `/admin/translations?reference_id=${reference_id}&locale_code=${locale}`
      )
      await post(
        "/admin/translations/batch",
        translations.length > 0
          ? { update: [{ id: translations[0].id, translations: texts }] }
          : {
              create: [
                {
                  reference: `storefront_studio_${row}`,
                  reference_id,
                  locale_code: locale,
                  translations: texts,
                },
              ],
            }
      )
    })
  },
  visit: async ({ request, sql }, use) => {
    const [{ token }] = await sql(
      "select token from api_key where type = 'publishable' order by created_at limit 1"
    )
    await use(async (locale) => {
      const { entry } = await answerOf(
        request.get("/store/content/entries/page/about-us", {
          headers: { "x-publishable-api-key": token },
          params: { locale },
        })
      )
      return {
        title: entry.title,
        blocks: entry.blocks.map(({ fields }: any) => fields),
      }
    })
  },
})

const notice = (page: Page) =>
  editor(page).getByRole("region", { name: "Texts changed in Medusa" })
const nextChange = (page: Page) => button(page, "Next change")
/** The two versions of a text, by the label of its field. */
const versions = (page: Page, label: string | RegExp) =>
  editor(page).getByRole("group", {
    name: label,
    exact: typeof label === "string",
  })
const keep = (page: Page, label: string) =>
  button(page, `Keep the draft: ${label}`)
const take = (page: Page, label: string) =>
  button(page, `Use the live text: ${label}`)
const problems = (page: Page) =>
  editor(page).getByRole("region", { name: /^Fix \d+ things? to publish$/ })
const selector = (page: Page) =>
  editor(page).getByRole("combobox", { name: "Language" })
async function choose(page: Page, name: string | RegExp) {
  await selector(page).click()
  await page.getByRole("option", { name }).click()
}
const publish = (page: Page) => button(page, "Publish").click()

test.beforeEach(({ get, post }) => setLocales(get, post, DE, LV))
test.afterEach(({ get, post }) => setLocales(get, post))

test("the draft's text is kept, and takes the place of Medusa's", async ({
  page,
  createLive,
  draftOf,
  editInMedusa,
  visit,
}) => {
  const id = await createLive()
  await editInMedusa(id, "entry", { title: "Wir" })
  await editInMedusa(id, "hero", { heading: "Servus" })
  await openAdmin(page, `${PATH}/${id}`)

  // In the original it is about every language, and the way to the first.
  await expect(notice(page)).toContainText(
    "2 texts were changed in Medusa’s translation screen (German)."
  )
  await nextChange(page).click()
  await expect(selector(page)).toHaveText("German")
  await expect(notice(page)).toContainText(
    "2 texts were changed in Medusa’s translation screen. Those changes are already live."
  )
  await expect(keep(page, "Title")).toBeFocused()
  const title = versions(page, "Title")
  await expect(title).toContainText("Two versions")
  await expect(title).toContainText("English: About us")
  await expect(title).toContainText("In this draftÜber uns")
  await expect(title).toContainText("Live nowWir")
  await expect(field(page, "Title")).toHaveCount(0)
  // The bar of a closed block says so too.
  await expect(
    editor(page).getByRole("listitem").filter({ hasText: "Hero" })
  ).toContainText("Two versions")

  await keep(page, "Title").click()
  await expect(field(page, "Title")).toBeFocused()
  await expect(field(page, "Title")).toHaveValue("Über uns")
  await expect(notice(page)).toContainText(
    "1 text was changed in Medusa’s translation screen. That change is already live."
  )
  await nextChange(page).click()
  await expect(keep(page, "Heading")).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(notice(page)).toBeHidden()
  await expect(progress(page)).toHaveText("Saved")
  expect((await draftOf(id)).translations[DE].title).toEqual({
    value: "Über uns",
    original: "About us",
    replaces: "Wir",
  })
  expect((await visit(DE)).title).toBe("Wir")

  // An undo makes it open again, but not in the way of the cursor.
  const message = editor(page).locator("[aria-live] > p", {
    hasText: /^(Un|Re)done/,
  })
  await page.keyboard.press("ControlOrMeta+z")
  await expect(notice(page)).toContainText("1 text was changed")
  await expect(field(page, "Heading")).toBeFocused()
  await expect(message).toHaveText(
    "Undone. Hero, Heading (German): No longer kept over the text in Medusa"
  )
  await page.keyboard.press("ControlOrMeta+Shift+z")
  await expect(notice(page)).toBeHidden()
  await expect(message).toHaveText(
    "Redone. Hero, Heading (German): Kept over the text in Medusa"
  )

  // It is settled, so what is typed next does not ask again.
  await field(page, "Heading").fill("Guten Tag")
  await expect(progress(page)).toHaveText("Saved")
  await expect(notice(page)).toBeHidden()

  await publish(page)
  await expectLive(page, "About us")
  const german = await visit(DE)
  expect(german.title).toBe("Über uns")
  expect(german.blocks[0].heading).toBe("Guten Tag")
  expect((await draftOf(id)).translations[DE].title).not.toHaveProperty(
    "replaces"
  )
})

test("Medusa's text is taken, as a translation of the original as it is now", async ({
  page,
  createLive,
  draftOf,
  editInMedusa,
  visit,
}) => {
  const id = await createLive()
  await editInMedusa(id, "entry", { title: "Wir" })
  await editInMedusa(id, "rich_text", { content: richText("Unsere Geschichte") })
  await openAdmin(page, `${PATH}/${id}`)
  await field(page, "Title").fill("Who we are")
  await choose(page, /^German/)
  await expect(versions(page, "Title")).toContainText("English: Who we are")

  await take(page, "Title").click()
  await expect(field(page, "Title")).toBeFocused()
  await expect(field(page, "Title")).toHaveValue("Wir")
  await expect(field(page, "Title")).toHaveAccessibleDescription(/^Translated/)
  await toggle(page, "Rich text: Geschichte").click()
  await expect(versions(page, "Text")).toContainText(
    "Live nowUnsere Geschichte"
  )
  await take(page, "Text").click()
  await expect(notice(page)).toBeHidden()
  await expect(progress(page)).toHaveText("Saved")
  const draft = await draftOf(id)
  expect(draft.translations[DE].title).toEqual({
    value: "Wir",
    original: "Who we are",
  })
  expect(draft.blocks[1].translations[DE].content.value).toBe(
    richText("Unsere Geschichte")
  )

  // Going on from it is no new conflict either.
  await field(page, "Title").fill("Wir alle")
  await expect(progress(page)).toHaveText("Saved")
  await expect(field(page, "Title")).toHaveValue("Wir alle")
  await publish(page)
  await expectLive(page, "Who we are")
  expect((await visit(DE)).title).toBe("Wir alle")
})

test("a text that was removed on either side is shown as removed", async ({
  page,
  createLive,
  draftOf,
  editInMedusa,
  visit,
}) => {
  const id = await createLive()
  await editInMedusa(id, "entry", { title: "" })
  await editInMedusa(id, "hero", { heading: "Servus", text: "Kommt herein" })
  await openAdmin(page, `${PATH}/${id}`)
  await expect(notice(page)).toContainText("3 texts were changed")
  await choose(page, /^German/)
  await expect(versions(page, "Title")).toContainText("Live nowRemoved")

  // The draft never had the second one, and now loses the first.
  await toggle(page, "Hero: Hallo").click()
  await expect(versions(page, "Text")).toContainText(
    "In this draftNot translated"
  )
  await take(page, "Heading").click()
  await field(page, "Heading").fill("")
  await expect(progress(page)).toHaveText("Saved")
  await editInMedusa(id, "hero", { heading: "Grüß Gott" })
  await page.reload()
  await choose(page, /^German/)
  await toggle(page, "Hero: Hello").click()
  await expect(versions(page, "Heading")).toContainText("In this draftRemoved")
  await expect(versions(page, "Heading")).toContainText("Live nowGrüß Gott")

  await take(page, "Title").click()
  await expect(field(page, "Title")).toHaveValue("")
  await keep(page, "Heading").click()
  await expect(field(page, "Heading")).toHaveValue("")
  await take(page, "Text").click()
  await expect(notice(page)).toBeHidden()
  await expect(progress(page)).toHaveText("Saved")
  expect((await draftOf(id)).translations[DE]).not.toHaveProperty("title")

  await publish(page)
  await expectLive(page, "About us")
  const german = await visit(DE)
  expect(german.title).toBe("About us")
  expect(german.blocks[0]).toMatchObject({
    heading: "Hello",
    text: "Kommt herein",
  })
})

test("a broken rich text can only be replaced", async ({
  page,
  createLive,
  editInMedusa,
  visit,
}) => {
  const id = await createLive()
  await editInMedusa(id, "rich_text", { content: "Nur Text" })
  await openAdmin(page, `${PATH}/${id}`)
  await nextChange(page).click()
  await expect(keep(page, "Text")).toBeFocused()
  await expect(versions(page, "Text")).toContainText("Live nowNur Text")
  await expect(take(page, "Text")).toBeDisabled()
  await expect(take(page, "Text")).toHaveAccessibleDescription(
    "This text isn’t valid here, so visitors get the original instead."
  )
  await take(page, "Text").click({ force: true })
  await expect(versions(page, "Text")).toBeVisible()

  await keep(page, "Text").click()
  await publish(page)
  await expectLive(page, "About us")
  expect((await visit(DE)).blocks[1].content).toEqual(
    JSON.parse(richText("Geschichte"))
  )
})

test("an edit made while the editor is open is shown when the publish is refused", async ({
  page,
  createLive,
  editInMedusa,
  visit,
}) => {
  const id = await createLive()
  await openAdmin(page, `${PATH}/${id}`)
  await field(page, "Title").fill("Who we are")
  await expect(progress(page)).toHaveText("Saved")
  await expect(notice(page)).toHaveCount(0)
  await editInMedusa(id, "entry", { title: "Wir" })
  await publish(page)

  const problem = problems(page).getByRole("button")
  await expect(problem).toHaveText(
    "Title (German): This text was changed in Medusa, under Settings → Translations. Choose which version to keep."
  )
  await expect(notice(page)).toContainText("1 text was changed")
  await problem.click()
  await expect(selector(page)).toHaveText("German")
  await expect(keep(page, "Title")).toBeFocused()
  await keep(page, "Title").click()
  await expect(problems(page)).toBeHidden()
  await expect(progress(page)).toHaveText("Saved")

  // It changes again after the choice, which was about another text.
  await editInMedusa(id, "entry", { title: "Wir alle" })
  await publish(page)
  await expect(problems(page)).toBeVisible()
  await expect(versions(page, "Title")).toContainText("Live nowWir alle")
  await take(page, "Title").click()
  await expect(problems(page)).toBeHidden()
  await publish(page)
  await expectLive(page, "Who we are")
  expect((await visit(DE)).title).toBe("Wir alle")
})

test("a save that finds an edit does not take away the field that is typed in", async ({
  page,
  createLive,
  editInMedusa,
}) => {
  const id = await createLive()
  await openAdmin(page, `${PATH}/${id}`)
  await choose(page, /^German/)
  // The list gives the focus back a moment after it is closed.
  await expect(selector(page)).toBeFocused()
  await editInMedusa(id, "entry", { title: "Wir" })
  await field(page, "Title").fill("Über")
  await expect(notice(page)).toContainText("1 text was changed")
  await expect(field(page, "Title")).toBeFocused()
  await expect(field(page, "Title")).toHaveAccessibleDescription(
    /^Two versions/
  )
  await page.keyboard.type(" mich")
  await expect(field(page, "Title")).toHaveValue("Über mich")
  await toggle(page, "Hero: Hallo").focus()
  await expect(versions(page, "Title")).toContainText("In this draftÜber mich")
})

test("typing the same text as Medusa's by chance settles nothing", async ({
  page,
  createLive,
  draftOf,
  editInMedusa,
  visit,
}) => {
  const id = await createLive()
  await openAdmin(page, `${PATH}/${id}`)
  await choose(page, /^German/)
  await expect(selector(page)).toBeFocused()
  await editInMedusa(id, "entry", { title: "Wir" })
  await field(page, "Title").fill("Wi")
  await expect(notice(page)).toContainText("1 text was changed")
  await page.keyboard.type("r")
  await expect(notice(page)).toBeHidden()
  await expect(progress(page)).toHaveText("Saved")
  await page.keyboard.type(" alle")
  await expect(notice(page)).toContainText("1 text was changed")
  await expect(field(page, "Title")).toHaveAccessibleDescription(
    /^Two versions/
  )
  await toggle(page, "Hero: Hallo").focus()
  await expect(versions(page, "Title")).toContainText("In this draftWir alle")
  await expect(progress(page)).toHaveText("Saved")
  expect((await draftOf(id)).translations[DE].title).not.toHaveProperty(
    "replaces"
  )
  await publish(page)
  await expect(problems(page).getByRole("listitem")).toHaveCount(1)
  expect((await visit(DE)).title).toBe("Wir")
})

test("clearing a field to type anew does not settle a text removed in Medusa", async ({
  page,
  createLive,
  draftOf,
  editInMedusa,
}) => {
  const id = await createLive()
  await openAdmin(page, `${PATH}/${id}`)
  await choose(page, /^German/)
  await expect(selector(page)).toBeFocused()
  await editInMedusa(id, "entry", { title: "" })
  await field(page, "Title").fill("Über")
  await expect(notice(page)).toContainText("1 text was changed")
  await field(page, "Title").fill("")
  await expect(notice(page)).toBeHidden()
  await page.keyboard.type("Neu")
  await expect(notice(page)).toContainText("1 text was changed")
  await toggle(page, "Hero: Hallo").focus()
  await expect(versions(page, "Title")).toContainText("In this draftNeu")
  await expect(versions(page, "Title")).toContainText("Live nowRemoved")
  await expect(progress(page)).toHaveText("Saved")
  expect((await draftOf(id)).translations[DE].title).not.toHaveProperty(
    "replaces"
  )
})

test("a closed block has the mark only in the language of the edit", async ({
  page,
  createLive,
  editInMedusa,
}) => {
  const id = await createLive()
  await editInMedusa(id, "hero", { heading: "Servus" })
  await openAdmin(page, `${PATH}/${id}`)
  const block = editor(page).getByRole("listitem").filter({ hasText: "Hero" })
  await choose(page, /^Latvian/)
  await expect(block).toContainText("2 missing")
  await expect(block).not.toContainText("Two versions")
  await choose(page, /^German/)
  await expect(block).toContainText("Two versions")
})

test("a text in a language that the store has removed can be settled", async ({
  page,
  get,
  post,
  createLive,
  editInMedusa,
  sql,
}) => {
  const id = await createLive({
    translations: {
      [DE]: { title: { value: "Über uns" } },
      [LV]: { title: { value: "Par mums" } },
    },
  })
  await editInMedusa(id, "entry", { title: "Mēs" }, LV)
  await editInMedusa(id, "hero", { heading: "Sveiki" }, LV)
  await setLocales(get, post, DE)
  await openAdmin(page, `${PATH}/${id}`)
  await expect(notice(page)).toContainText("(lv-LV)")
  await field(page, "Title").fill("Who we are")
  await publish(page)

  await expect(problems(page).getByRole("listitem")).toHaveCount(2)
  await tab(page, "Settings").click()
  await choose(page, /^German/)
  await expect(notice(page)).toHaveCount(0)
  await problems(page)
    .getByRole("button", { name: /^Title \(lv-LV\)/ })
    .click()
  await expect(selector(page)).toHaveText("Original (English)")
  await expect(keep(page, "Title (lv-LV)")).toBeFocused()
  await expect(
    editor(page).getByRole("region", { name: "Texts in other languages" })
  ).toContainText("These languages can’t be chosen above.")
  await expect(versions(page, "Title (lv-LV)")).toContainText(
    "In this draftPar mums"
  )

  // It has no field, so the next one to settle gets the focus, and then Publish.
  await keep(page, "Title (lv-LV)").click()
  await expect(problems(page).getByRole("listitem")).toHaveCount(1)
  const heading = versions(page, /Heading.*\(lv-LV\)$/)
  await expect(heading).toContainText("Live nowSveiki")
  await expect(
    heading.getByRole("button", { name: /^Keep the draft/ })
  ).toBeFocused()
  await heading.getByRole("button", { name: /^Use the live text/ }).click()
  await expect(problems(page)).toBeHidden()
  await expect(notice(page)).toBeHidden()
  await expect(button(page, "Publish")).toBeFocused()
  await publish(page)
  await expectLive(page, "Who we are")
  const [{ translations }] = await sql(
    "select translations from translation where reference_id = $1 and locale_code = $2",
    [id, LV]
  )
  expect(translations.title).toBe("Par mums")
})

test("the next change is found in every tab, and an image that is gone is not taken", async ({
  page,
  createLive,
  editInMedusa,
}) => {
  const id = await createLive()
  await editInMedusa(id, "hero", { image: "image_1" })
  await editInMedusa(id, "page", { seo_title: "Alles über uns" })
  await openAdmin(page, `${PATH}/${id}`)
  await nextChange(page).click()
  await expect(keep(page, "Image")).toBeFocused()
  // From there to the next, which is on another tab.
  await nextChange(page).click()
  await expect(tab(page, "Settings")).toHaveAttribute("aria-selected", "true")
  await expect(keep(page, "Title")).toBeFocused()
  await take(page, "Title").click()
  await expect(field(page, "Title")).toHaveValue("Alles über uns")
  await nextChange(page).click()
  await expect(versions(page, "Image")).toContainText("Live nowMissing image")
  await expect(button(page, "Use the live image: Image")).toBeDisabled()
  await keep(page, "Image").click()
  await expect(versions(page, "Image")).toHaveCount(0)
  await expect(button(page, "Add image: Image")).toBeFocused()
  await publish(page)
  await expectLive(page, "About us")
})

test("a choice is among the changes that someone else was faster with", async ({
  page,
  request,
  createLive,
  editInMedusa,
}) => {
  const id = await createLive()
  await editInMedusa(id, "entry", { title: "Wir" })
  await openAdmin(page, `${PATH}/${id}`)
  await choose(page, /^German/)
  await expect(versions(page, "Title")).toBeVisible()
  await answerOf(
    request.post(`${ENTRIES}/${id}`, {
      data: { revision: 1, title: "Theirs", slug: "about-us" },
      headers: await addUser(request, "Jane", "Doe"),
    })
  )
  await keep(page, "Title").click()
  await expect(changesDialog(page).getByRole("listitem")).toHaveText([
    /^Title \(German\)\s*Kept over the text in Medusa$/,
  ])
})

test("the editor says so when Medusa's texts could not be read", async ({
  page,
  createLive,
  editInMedusa,
}) => {
  const id = await createLive()
  await editInMedusa(id, "entry", { title: "Wir" })
  const address = `**${ENTRIES}/${id}`
  await page.route(address, async (route) => {
    const response = await route.fetch()
    const { entry, ...answer } = await response.json()
    await route.fulfill({
      response,
      json: { ...answer, entry: { ...entry, medusa_edits: null } },
    })
  })
  await openAdmin(page, `${PATH}/${id}`)
  await expect(notice(page)).toContainText(
    "Medusa’s translations could not be read"
  )
  const tryAgain = notice(page).getByRole("button", { name: "Try again" })
  const answered = page.waitForResponse(address)
  await tryAgain.click()
  await answered
  await expect(tryAgain).toBeEnabled()
  await expect(notice(page)).toContainText("could not be read")
  await page.unroute(address)
  await tryAgain.click()
  await expect(notice(page)).toContainText("1 text was changed")
})

test("on a phone, it can be done with a finger", async ({
  page,
  createLive,
  editInMedusa,
}) => {
  const id = await createLive()
  await editInMedusa(id, "entry", {
    title: "Ein sehr langer Titel, der auf einem Telefon nicht in eine Zeile passt",
  })
  await page.setViewportSize(PHONE)
  await openAdmin(page, `${PATH}/${id}`)
  expect(await tapHeight(nextChange(page))).toBeGreaterThanOrEqual(44)
  await nextChange(page).click()
  await expect(keep(page, "Title")).toBeFocused()
  for (const target of [keep(page, "Title"), take(page, "Title")]) {
    await target.scrollIntoViewIfNeeded()
    expect(await tapHeight(target)).toBeGreaterThanOrEqual(44)
  }
  expect(
    await editor(page).evaluate(
      ({ scrollWidth, clientWidth }) => scrollWidth > clientWidth
    )
  ).toBe(false)
  await take(page, "Title").click()
  await expect(field(page, "Title")).toHaveValue(/^Ein sehr langer Titel/)
})
