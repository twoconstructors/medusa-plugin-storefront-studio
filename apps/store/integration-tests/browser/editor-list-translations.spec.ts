/** The questions of an FAQ in a language, and what was edited of them in Medusa. */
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
  prompt,
  publishPage,
  questionList as list,
  questionTitle as title,
  questionTitles as titles,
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

type Texts = { question?: string; answer?: string }

const test = base.extend<{
  /** Creates a page of these blocks, and gives back its id. */
  create: (...blocks: object[]) => Promise<string>
  /** The same, and publishes it. */
  createLive: (...blocks: object[]) => Promise<string>
  /** Gives back the FAQ of the draft that is stored. It is the first block. */
  faqOf: (id: string) => Promise<any>
  /** Changes texts of a question as Medusa's own screen does. */
  editInMedusa: (id: string, texts: Texts, locale?: string) => Promise<void>
  /** The questions that visitors get in German. */
  visit: () => Promise<Texts[]>
}>({
  create: async ({ post }, use) => {
    await use(async (...blocks) => {
      const { entry } = await post(ENTRIES, {
        type: "page",
        title: "About us",
        slug: "about-us",
        translations: { [DE]: { title: { value: "Über uns" } } },
        blocks,
      })
      return entry.id
    })
  },
  createLive: async ({ create, post }, use) => {
    await use(async (...blocks) => {
      const id = await create(...blocks)
      await post(`${ENTRIES}/${id}/publish`, { revision: 1 })
      return id
    })
  },
  faqOf: async ({ get }, use) => {
    await use(
      async (id) => (await get(`${ENTRIES}/${id}`)).entry.draft.blocks[0]
    )
  },
  editInMedusa: async ({ get, post }, use) => {
    await use(async (reference_id, texts, locale = DE) => {
      const { translations } = await get(
        `/admin/translations?reference_id=${reference_id}&locale_code=${locale}`
      )
      expect(translations).toHaveLength(1)
      await post("/admin/translations/batch", {
        update: [{ id: translations[0].id, translations: texts }],
      })
    })
  },
  visit: async ({ request, sql }, use) => {
    const [{ token }] = await sql(
      "select token from api_key where type = 'publishable' order by created_at limit 1"
    )
    await use(async () => {
      const { entry } = await answerOf(
        request.get("/store/content/entries/page/about-us", {
          headers: { "x-publishable-api-key": token },
          params: { locale: DE },
        })
      )
      return entry.blocks[0].fields.questions.map(({ fields }: any) => fields)
    })
  },
})

/** A question with its translations, each from the question as it is. */
const question = (
  question: string,
  answer: string,
  translations: Record<string, Texts> = {}
) => ({
  fields: { question, answer },
  translations: Object.fromEntries(
    Object.entries(translations).map(([locale, texts]) => [
      locale,
      Object.fromEntries(
        Object.entries(texts).map(([name, value]) => [name, { value }])
      ),
    ])
  ),
})
const faq = (...questions: object[]) => ({
  type: "faq",
  fields: { heading: "Help", questions },
  translations: { [DE]: { heading: { value: "Hilfe" } } },
})
const SHIP = question("Do you ship?", "Yes.", {
  [DE]: { question: "Versendet ihr?", answer: "Ja." },
})
const LINEN = question("Is it linen?", "Always.", {
  [DE]: { question: "Ist es Leinen?", answer: "Immer." },
})

const selector = (page: Page) =>
  editor(page).getByRole("combobox", { name: "Language" })
async function choose(page: Page, name: string | RegExp) {
  await selector(page).click()
  await page.getByRole("option", { name }).click()
  // The list gives the focus back a moment after it is closed.
  await expect(selector(page)).toBeFocused()
}
const summary = (page: Page) =>
  editor(page).getByRole("region", { name: /^Translation into/ })
const next = (page: Page) => button(page, "Next missing")
/** The bar of a block or a question, with what is in it. */
const row = (page: Page, text: string) =>
  editor(page).getByRole("listitem").filter({ hasText: text }).last()
/** A field with its original and its mark. */
const place = (page: Page, name: string) =>
  list(page).locator(`[data-path$=".translations.${DE}.${name}"]`)
const notice = (page: Page) =>
  editor(page).getByRole("region", { name: "Texts changed in Medusa" })
const nextChange = (page: Page) => button(page, "Next change")
/** The two versions of a text, by the label of its field. */
const versions = (page: Page, label: string) =>
  editor(page).getByRole("group", { name: label, exact: true })
const keep = (page: Page, label: string) =>
  button(page, `Keep the draft: ${label}`)
const take = (page: Page, label: string) =>
  button(page, `Use the live text: ${label}`)
const problems = (page: Page) =>
  editor(page).getByRole("region", { name: /^Fix \d+ things? to publish$/ })

test.beforeEach(({ get, post }) => setLocales(get, post, DE, LV))
test.afterEach(({ get, post }) => setLocales(get, post))

test("a question and its answer are translated, and are there after a reload", async ({
  page,
  create,
  faqOf,
  visit,
}) => {
  const id = await create(
    faq(question("Do you ship?", "Yes."), question("Is it linen?", "Always."))
  )
  await openAdmin(page, `${PATH}/${id}`)
  await choose(page, /^German/)
  await expect(summary(page)).toContainText("2 of 6 texts translated")
  await expect(row(page, "FAQ")).toContainText("4 missing")
  await toggle(page, "FAQ: Hilfe").click()
  await expect(titles(page)).toHaveText(["Do you ship?", "Is it linen?"])
  await expect(row(page, "Do you ship?")).toContainText("2 missing")

  // Only the original has these.
  await expect(button(page, "Add question")).toHaveCount(0)
  await expect(
    list(page).getByRole("button", { name: /actions$|^Remove/ })
  ).toHaveCount(0)
  const sent = watchChanges(page)
  await title(page, "Do you ship?").focus()
  await page.keyboard.press("Alt+ArrowDown")
  await expect(titles(page)).toHaveText(["Do you ship?", "Is it linen?"])

  await page.keyboard.press("Enter")
  await expect(place(page, "question")).toContainText("English: Do you ship?")
  await expect(place(page, "question")).toContainText("Missing")
  await expect(place(page, "answer")).toContainText("English: Yes.")
  expect(sent).toEqual([])
  await field(page, "Question").fill("Versendet ihr?")
  await expect(place(page, "question")).toContainText("Translated")
  // The row has the text of the language too, as the bar of a block.
  await expect(titles(page)).toHaveText(["Versendet ihr?", "Is it linen?"])
  await field(page, "Answer").fill("Ja.\nÜberallhin.")
  await title(page, "Versendet ihr?").click()
  await expect(field(page, "Question")).toBeHidden()
  await expect(row(page, "Versendet ihr?")).toContainText("Translated")
  await toggle(page, "FAQ: Hilfe").click()
  await expect(row(page, "FAQ")).toContainText("2 missing")
  await expect(summary(page)).toContainText("4 of 6 texts translated")
  await expect(progress(page)).toHaveText("Saved")

  const stored = (await faqOf(id)).fields.questions
  expect(stored).toMatchObject([
    {
      fields: { question: "Do you ship?", answer: "Yes." },
      translations: {
        [DE]: {
          question: { value: "Versendet ihr?", original: "Do you ship?" },
          answer: { value: "Ja.\nÜberallhin.", original: "Yes." },
        },
      },
    },
    { fields: { question: "Is it linen?" }, translations: {} },
  ])
  await expect(
    editor(page).frameLocator("iframe").getByText("Versendet ihr?")
  ).toBeAttached()

  await page.reload()
  await choose(page, /^German\s*2 missing$/)
  await toggle(page, "FAQ: Hilfe").click()
  await title(page, "Versendet ihr?").click()
  await expect(field(page, "Question")).toHaveValue("Versendet ihr?")
  await expect(field(page, "Answer")).toHaveValue("Ja.\nÜberallhin.")

  // The original and the other language are as they were.
  await choose(page, /^Latvian/)
  await expect(field(page, "Question")).toHaveValue("")
  await choose(page, "Original")
  await expect(field(page, "Question")).toHaveValue("Do you ship?")
  await expect(button(page, "Add question")).toBeVisible()
  await publishPage(page)
  await expectLive(page, "About us")
  expect(await visit()).toEqual([
    { question: "Versendet ihr?", answer: "Ja.\nÜberallhin." },
    { question: "Is it linen?", answer: "Always." },
  ])
})

test("the next missing text leads from a block into a closed question, and out", async ({
  page,
  create,
}) => {
  const questions = faq(
    question("Do you ship?", "Yes."),
    question("Is it linen?", "Always.", {
      [DE]: { question: "Ist es Leinen?" },
    })
  )
  const id = await create({ ...questions, translations: {} }, hero("Hello"))
  await openAdmin(page, `${PATH}/${id}`)
  await choose(page, /^German/)
  await next(page).click()
  await expect(field(page, "Heading")).toBeFocused()
  await expect(title(page, "Do you ship?")).toHaveAttribute(
    "aria-expanded",
    "false"
  )

  await next(page).click()
  await expect(field(page, "Question")).toBeFocused()
  await expect(title(page, "Do you ship?")).toHaveAttribute(
    "aria-expanded",
    "true"
  )
  await page.keyboard.type("Versendet ihr?")
  await next(page).click()
  await expect(field(page, "Answer")).toBeFocused()
  // Past the question that is translated, to its answer.
  await next(page).click()
  await expect(field(page, "Answer")).toHaveCount(2)
  await expect(field(page, "Answer").nth(1)).toBeFocused()

  // It goes on from there, also when the question was closed meanwhile.
  await title(page, "Ist es Leinen?").click()
  await expect(field(page, "Answer")).toHaveCount(1)
  await next(page).click()
  await expect(field(page, "Heading").nth(1)).toBeFocused()
  await next(page).click()
  await expect(field(page, "Heading").first()).toBeFocused()
})

test("a translation is out of date when its question changes, until it is still correct", async ({
  page,
  create,
  faqOf,
}) => {
  const id = await create(faq(SHIP, LINEN))
  await openAdmin(page, `${PATH}/${id}`)
  await toggle(page, "FAQ: Help").click()
  await title(page, "Do you ship?").click()
  await field(page, "Question").fill("Do you ship abroad?")
  await title(page, "Do you ship abroad?").click()
  await choose(page, /^German\s*1 out of date$/)

  await expect(summary(page)).toContainText(
    "6 of 6 texts translated, 1 out of date"
  )
  await expect(row(page, "Versendet ihr?")).toContainText("1 out of date")
  await expect(row(page, "Ist es Leinen?")).toContainText("Translated")
  await title(page, "Versendet ihr?").click()
  await expect(place(page, "question")).toContainText(
    "English: Do you ship abroad? (was “Do you ship?”)"
  )
  await button(page, "Still correct: Question").click()
  await expect(field(page, "Question")).toBeFocused()
  await expect(field(page, "Question")).toHaveValue("Versendet ihr?")
  await expect(place(page, "question")).toContainText("Translated")
  await expect(summary(page)).not.toContainText("out of date")
  await expect(progress(page)).toHaveText("Saved")
  expect((await faqOf(id)).fields.questions[0].translations[DE]).toEqual({
    question: { value: "Versendet ihr?", original: "Do you ship abroad?" },
    answer: { value: "Ja.", original: "Yes." },
  })
})

test("a question that is moved keeps its translations, and one that is removed takes them along", async ({
  page,
  createLive,
  faqOf,
  sql,
  visit,
}) => {
  const washing = question("Can I wash it?", "At 40 °C.", {
    [DE]: { question: "Kann ich es waschen?", answer: "Bei 40 °C." },
  })
  const id = await createLive(faq(SHIP, LINEN, washing))
  const [ship, linen, wash] = (await faqOf(id)).fields.questions
  const inMedusa = async (questionId: string) =>
    await sql("select id from translation where reference_id = $1", [
      questionId,
    ])
  expect(await inMedusa(ship.id)).toHaveLength(1)

  await openAdmin(page, `${PATH}/${id}`)
  await toggle(page, "FAQ: Help").click()
  await title(page, "Can I wash it?").focus()
  await page.keyboard.press("Alt+ArrowUp")
  await title(page, "Do you ship?").click()
  await button(page, "Remove Question: Do you ship?").click()
  await prompt(page).getByRole("button", { name: "Remove" }).click()
  await expect(titles(page)).toHaveText(["Can I wash it?", "Is it linen?"])

  await choose(page, /^German\s*Translated$/)
  await expect(titles(page)).toHaveText([
    "Kann ich es waschen?",
    "Ist es Leinen?",
  ])
  await expect(summary(page)).toContainText("6 of 6 texts translated")
  await title(page, "Kann ich es waschen?").click()
  await expect(field(page, "Answer")).toHaveValue("Bei 40 °C.")
  await expect(progress(page)).toHaveText("Saved")
  expect((await faqOf(id)).fields.questions).toEqual([wash, linen])

  await publishPage(page)
  await expectLive(page, "About us")
  expect(await visit()).toEqual([
    { question: "Kann ich es waschen?", answer: "Bei 40 °C." },
    { question: "Ist es Leinen?", answer: "Immer." },
  ])
  expect(await inMedusa(ship.id)).toEqual([])
})

test("a question that was edited in Medusa is settled either way", async ({
  page,
  createLive,
  faqOf,
  editInMedusa,
  visit,
}) => {
  const id = await createLive(faq(LINEN, SHIP))
  const [, ship] = (await faqOf(id)).fields.questions
  await editInMedusa(ship.id, { question: "Liefert ihr?", answer: "Klar." })
  await openAdmin(page, `${PATH}/${id}`)
  await expect(notice(page)).toContainText(
    "2 texts were changed in Medusa’s translation screen (German)."
  )
  await choose(page, /^German/)
  await expect(row(page, "FAQ")).toContainText("Two versions")
  await toggle(page, "FAQ: Hilfe").click()
  await expect(row(page, "Versendet ihr?")).toContainText("Two versions")
  await expect(row(page, "Ist es Leinen?")).not.toContainText("Two versions")

  // Into the closed question.
  await nextChange(page).click()
  await expect(keep(page, "Question")).toBeFocused()
  await expect(versions(page, "Question")).toContainText(
    "English: Do you ship?"
  )
  await expect(versions(page, "Question")).toContainText(
    "In this draftVersendet ihr?"
  )
  await expect(versions(page, "Question")).toContainText("Live nowLiefert ihr?")
  await page.keyboard.press("Enter")
  await expect(field(page, "Question")).toBeFocused()
  await expect(field(page, "Question")).toHaveValue("Versendet ihr?")
  await nextChange(page).click()
  await expect(keep(page, "Answer")).toBeFocused()
  await take(page, "Answer").click()
  await expect(field(page, "Answer")).toBeFocused()
  await expect(field(page, "Answer")).toHaveValue("Klar.")
  await expect(notice(page)).toBeHidden()
  await expect(progress(page)).toHaveText("Saved")
  expect((await faqOf(id)).fields.questions[1].translations[DE]).toEqual({
    question: {
      value: "Versendet ihr?",
      original: "Do you ship?",
      replaces: "Liefert ihr?",
    },
    answer: { value: "Klar.", original: "Yes." },
  })

  await publishPage(page)
  await expectLive(page, "About us")
  expect((await visit())[1]).toEqual({
    question: "Versendet ihr?",
    answer: "Klar.",
  })
})

test("a refused publish leads to each question that was edited in Medusa", async ({
  page,
  createLive,
  faqOf,
  editInMedusa,
  visit,
}) => {
  const id = await createLive(faq(SHIP, LINEN))
  const [ship, linen] = (await faqOf(id)).fields.questions
  await openAdmin(page, `${PATH}/${id}`)
  await field(page, "Title").fill("Who we are")
  await expect(progress(page)).toHaveText("Saved")
  await editInMedusa(ship.id, { question: "Liefert ihr?" })
  await editInMedusa(linen.id, { answer: "Klar." })
  await publishPage(page)

  const problem = problems(page).getByRole("button")
  const text =
    "This text was changed in Medusa, under Settings → Translations. Choose which version to keep."
  await expect(problem).toHaveText([
    `FAQ, Question (Do you ship?), Question (German): ${text}`,
    `FAQ, Question (Is it linen?), Answer (German): ${text}`,
  ])
  await problem.first().click()
  await expect(selector(page)).toHaveText("German")
  await expect(keep(page, "Question")).toBeFocused()
  await keep(page, "Question").click()
  await expect(problem).toHaveCount(1)
  // The closed one says what the publish missed.
  await expect(row(page, "Ist es Leinen?")).toContainText("1 to fix")
  await problem.click()
  await expect(keep(page, "Answer")).toBeFocused()
  await take(page, "Answer").click()
  await expect(problems(page)).toBeHidden()

  await publishPage(page)
  await expectLive(page, "Who we are")
  expect(await visit()).toEqual([
    { question: "Versendet ihr?", answer: "Ja." },
    { question: "Ist es Leinen?", answer: "Klar." },
  ])
})

test("a question in a language that the store has removed can be settled", async ({
  page,
  get,
  post,
  createLive,
  faqOf,
  editInMedusa,
  sql,
}) => {
  const id = await createLive(
    faq(
      question("Do you ship?", "Yes.", {
        [LV]: { question: "Vai sūtāt?", answer: "Jā." },
      })
    )
  )
  const [ship] = (await faqOf(id)).fields.questions
  await editInMedusa(ship.id, { question: "Vai piegādājat?", answer: "" }, LV)
  await setLocales(get, post, DE)
  await openAdmin(page, `${PATH}/${id}`)
  await field(page, "Title").fill("Who we are")
  await expect(progress(page)).toHaveText("Saved")
  await publishPage(page)
  await expect(problems(page).getByRole("listitem")).toHaveCount(2)

  // It is above the form of the original, and in no language that can be chosen.
  const name = (text: string) => `FAQ, Question (Do you ship?), ${text} (lv-LV)`
  await choose(page, /^German/)
  await expect(notice(page)).toHaveCount(0)
  await problems(page)
    .getByRole("button", { name: new RegExp("Question \\(lv-LV\\)") })
    .click()
  await expect(selector(page)).toHaveText("Original (English)")
  await expect(keep(page, name("Question"))).toBeFocused()
  await expect(versions(page, name("Question"))).toContainText(
    "In this draftVai sūtāt?"
  )
  await expect(versions(page, name("Answer"))).toContainText("Live nowRemoved")
  await take(page, name("Question")).click()
  await expect(keep(page, name("Answer"))).toBeFocused()
  await keep(page, name("Answer")).click()
  await expect(problems(page)).toBeHidden()
  await expect(button(page, "Publish")).toBeFocused()

  await publishPage(page)
  await expectLive(page, "Who we are")
  const [{ translations }] = await sql(
    "select translations from translation where reference_id = $1 and locale_code = $2",
    [ship.id, LV]
  )
  expect(translations).toMatchObject({
    question: "Vai piegādājat?",
    answer: "Jā.",
  })
})

test("a translated answer that someone else was faster with can be copied", async ({
  page,
  request,
  create,
}) => {
  const id = await create(faq(SHIP, question("Is it linen?", "Always.")))
  await openAdmin(page, `${PATH}/${id}`)
  await choose(page, /^German/)
  await toggle(page, "FAQ: Hilfe").click()
  await title(page, "Is it linen?").click()
  await answerOf(
    request.post(`${ENTRIES}/${id}`, {
      data: { revision: 1, title: "Theirs", slug: "about-us" },
      headers: await addUser(request, "Jane", "Doe"),
    })
  )
  await field(page, "Answer").fill("Immer.")
  await expect(changesDialog(page).getByRole("listitem")).toHaveText([
    /^FAQ, Question \(Is it linen\?\), Answer \(German\)\s*Immer\./,
  ])
})

test("on a phone, a question can be translated with a finger", async ({
  page,
  create,
}) => {
  const long = "Do you also ship to islands that are not in the European Union?"
  const id = await create(faq(question(long, "Yes."), LINEN))
  await page.setViewportSize(PHONE)
  await openAdmin(page, `${PATH}/${id}`)
  await choose(page, /^German/)
  await toggle(page, "FAQ: Hilfe").click()
  for (const name of [long, "Ist es Leinen?"]) {
    await title(page, name).scrollIntoViewIfNeeded()
    expect(await tapHeight(title(page, name))).toBeGreaterThanOrEqual(44)
  }
  await expect(row(page, long)).toContainText("2 missing")
  await title(page, long).click()
  await field(page, "Question").fill("Versendet ihr auch auf Inseln?")
  await expect(progress(page)).toHaveText(/^Saved/)
  expect(
    await editor(page).evaluate(
      ({ scrollWidth, clientWidth }) => scrollWidth > clientWidth
    )
  ).toBe(false)
})
