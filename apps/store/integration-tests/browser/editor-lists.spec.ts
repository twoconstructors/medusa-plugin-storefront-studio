/** A list in a block, such as the questions of an FAQ. */
import type { Locator, Page } from "@playwright/test"
import {
  addUser,
  answerOf,
  button,
  changesDialog,
  editor,
  ENTRIES,
  expectLive,
  field,
  holdChanges,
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
  waitPastSave,
} from "./editor"
import { expect, openAdmin, PHONE, test, type Row } from "./test"

const menu = (page: Page, name: string) => button(page, `${name} actions`)
const bin = (page: Page, name: string) => button(page, `Remove ${name}`)
const addQuestion = (page: Page) => button(page, "Add question")
const action = (page: Page, name: string) =>
  page.getByRole("menuitem", { name })
const problems = (page: Page) =>
  editor(page).getByRole("region", { name: /^Fix \d+ things? to publish$/ })
const preview = (page: Page) => editor(page).frameLocator("iframe")

const question = (question: string, answer = `${question} Yes.`) => ({
  fields: { question, answer },
})
const faq = (...questions: object[]) => ({
  type: "faq",
  fields: { heading: "Help", questions },
})
const about = (...blocks: object[]) => ({
  type: "page",
  title: "About",
  slug: "about",
  blocks,
})

test("questions are added, and are there after a reload", async ({
  page,
  get,
  post,
}) => {
  const { entry } = await post(ENTRIES, about())
  const stored = async () =>
    (await get(`${ENTRIES}/${entry.id}`)).entry.draft.blocks
  await openAdmin(page, `${PATH}/${entry.id}`)

  await button(page, "Add block").click()
  await page
    .getByRole("dialog", { name: "Add a block" })
    .getByRole("button", { name: "FAQ" })
    .click()
  await expect(field(page, "Heading")).toBeFocused()
  await expect(titles(page)).toHaveCount(0)
  // What it needs is below its name while it is closed.
  await toggle(page, "FAQ").click()
  await expect(editor(page).getByText("No questions")).toBeVisible()
  await toggle(page, "FAQ").click()

  await addQuestion(page).click()
  await expect(field(page, "Question")).toBeFocused()
  await expect(titles(page)).toHaveText(["Question 1"])
  await expect(title(page, "Question 1")).toHaveAttribute(
    "aria-expanded",
    "true"
  )
  await page.keyboard.type("Do you ship abroad?")
  await expect(titles(page)).toHaveText(["Do you ship abroad?"])
  await page.keyboard.press("Tab")
  await expect(field(page, "Answer")).toBeFocused()
  await page.keyboard.type("Yes.\nEverywhere.")
  await title(page, "Do you ship abroad?").click()
  await expect(field(page, "Question")).toBeHidden()

  // With the keyboard only.
  await addQuestion(page).focus()
  await page.keyboard.press("Enter")
  await expect(field(page, "Question")).toBeFocused()
  await page.keyboard.type("Is it linen?")
  await field(page, "Answer").fill("Always.")
  await expect(progress(page)).toHaveText("Saved")

  expect(await stored()).toEqual([
    {
      id: expect.stringMatching(/^sffaq_/),
      type: "faq",
      locales: null,
      fields: {
        heading: "",
        questions: [
          {
            id: expect.stringMatching(/^sffaqitem_/),
            fields: {
              question: "Do you ship abroad?",
              answer: "Yes.\nEverywhere.",
            },
            translations: {},
          },
          {
            id: expect.stringMatching(/^sffaqitem_/),
            fields: { question: "Is it linen?", answer: "Always." },
            translations: {},
          },
        ],
      },
      translations: {},
    },
  ])
  await expect(preview(page).getByText("Is it linen?")).toBeAttached()

  await page.reload()
  await toggle(page, "FAQ: Do you ship abroad\\?").click()
  await expect(titles(page)).toHaveText(["Do you ship abroad?", "Is it linen?"])
  await expect(field(page, "Question")).toBeHidden()
  await title(page, "Is it linen?").click()
  await expect(field(page, "Question")).toHaveValue("Is it linen?")
  await expect(field(page, "Answer")).toHaveValue("Always.")
  await publishPage(page)
  await expectLive(page, "About")
})

test("nothing typed in a new question is lost while it gets its id", async ({
  page,
  get,
  post,
}) => {
  const { entry } = await post(ENTRIES, about(faq(question("First?"))))
  const questions = async () =>
    (await get(`${ENTRIES}/${entry.id}`)).entry.draft.blocks[0].fields.questions
  const [first] = await questions()
  await openAdmin(page, `${PATH}/${entry.id}`)
  await toggle(page, "FAQ: Help").click()
  const changes = await holdChanges(page)

  await addQuestion(page).click()
  await page.keyboard.type("One")
  await expect.poll(changes.count).toBe(1)
  await page.keyboard.type(" two")
  // It moves while the save is on its way, and stays where it is put.
  await title(page, "One two").focus()
  await page.keyboard.press("Alt+ArrowUp")
  await expect(titles(page)).toHaveText(["One two", "First?"])
  await field(page, "Question").focus()
  await page.keyboard.press("End")
  await changes.letOneThrough()

  await expect.poll(changes.count).toBe(2)
  const id = (await questions())[1].id
  expect(id).toMatch(/^sffaqitem_/)
  await expect(field(page, "Question")).toBeFocused()
  await page.keyboard.type(" three")
  await changes.letOneThrough()
  await changes.letOneThrough()

  await expect(progress(page)).toHaveText("Saved")
  await expect(field(page, "Question")).toBeFocused()
  await expect(field(page, "Question")).toHaveValue("One two three")
  await expect(titles(page)).toHaveText(["One two three", "First?"])
  expect(await questions()).toEqual([
    { id, fields: { question: "One two three", answer: "" }, translations: {} },
    first,
  ])
})

test("questions move with the menu and with the keyboard, and keep their ids", async ({
  page,
  get,
  post,
}) => {
  const { entry } = await post(
    ENTRIES,
    about(faq(question("A"), question("B"), question("C")))
  )
  const stored = async () =>
    (await get(`${ENTRIES}/${entry.id}`)).entry.draft.blocks[0].fields.questions
  const [a, b, c] = await stored()
  await openAdmin(page, `${PATH}/${entry.id}`)
  await toggle(page, "FAQ: Help").click()

  // Only an open one has a menu and a bin.
  await expect(menu(page, "Question: A")).toHaveCount(0)
  await expect(bin(page, "Question: A")).toHaveCount(0)
  for (const name of ["A", "C"]) {
    await title(page, name).click()
  }

  // At both ends, the menu says why not. It has nothing but the two moves.
  await menu(page, "Question: A").click()
  await expect(page.getByRole("menuitem")).toHaveCount(2)
  await expect(action(page, "Move up")).toBeDisabled()
  await expect(action(page, "Move up")).toContainText("This is the first one.")
  await page.keyboard.press("Escape")
  await expect(menu(page, "Question: A")).toBeFocused()
  await menu(page, "Question: C").click()
  await expect(action(page, "Move down")).toBeDisabled()
  await expect(action(page, "Move down")).toContainText("This is the last one.")
  await page.keyboard.press("Escape")

  await menu(page, "Question: A").click()
  await action(page, "Move down").click()
  await expect(titles(page)).toHaveText(["B", "A", "C"])
  await expect(menu(page, "Question: A")).toBeFocused()
  await expect(
    editor(page).getByText("Question: A is now 2 of 3.")
  ).toBeAttached()
  await expect(progress(page)).toHaveText("Saved")
  expect(await stored()).toEqual([b, a, c])

  // From its title and from its menu, and an open one stays open.
  await title(page, "C").click()
  await title(page, "A").focus()
  await expect(title(page, "A")).toBeFocused()
  await page.keyboard.press("Alt+ArrowDown")
  await expect(titles(page)).toHaveText(["B", "C", "A"])
  await expect(title(page, "A")).toBeFocused()
  await expect(field(page, "Question")).toHaveValue("A")
  await menu(page, "Question: A").focus()
  await page.keyboard.press("Alt+ArrowUp")
  await expect(titles(page)).toHaveText(["B", "A", "C"])
  await expect(menu(page, "Question: A")).toBeFocused()
  await expect(page.getByRole("menu")).toBeHidden()
  await title(page, "A").focus()
  await page.keyboard.press("Alt+ArrowUp")
  await expect(titles(page)).toHaveText(["A", "B", "C"])
  await expect(progress(page)).toHaveText("Saved")
  expect(await stored()).toEqual([a, b, c])

  // Not past the end, and the block stays where it is.
  const sent = watchChanges(page)
  await page.keyboard.press("Alt+ArrowUp")
  await expect(title(page, "A")).toBeFocused()
  await waitPastSave(page)
  expect(sent).toEqual([])

  await title(page, "C").focus()
  await page.keyboard.press("Alt+ArrowUp")
  await expect(titles(page)).toHaveText(["A", "C", "B"])

  // From its bin too, which keeps the focus for the next move.
  await bin(page, "Question: A").focus()
  await page.keyboard.press("Alt+ArrowDown")
  await expect(titles(page)).toHaveText(["C", "A", "B"])
  await expect(bin(page, "Question: A")).toBeFocused()
  await page.keyboard.press("Alt+ArrowDown")
  await expect(titles(page)).toHaveText(["C", "B", "A"])
  await expect(bin(page, "Question: A")).toBeFocused()
  await expect(progress(page)).toHaveText("Saved")
  await page.reload()
  await toggle(page, "FAQ: Help").click()
  await expect(titles(page)).toHaveText(["C", "B", "A"])
  expect(await stored()).toEqual([c, b, a])
})

test("removing a question asks first when it has content", async ({
  page,
  get,
  post,
}) => {
  const { entry } = await post(
    ENTRIES,
    about(
      faq(
        question("A"),
        { fields: {} },
        // Its translations count, although they are not on the screen.
        { translations: { "de-DE": { question: { value: "Warum?" } } } }
      )
    )
  )
  const stored = async () =>
    (await get(`${ENTRIES}/${entry.id}`)).entry.draft.blocks[0].fields.questions
  const [a, , translated] = await stored()
  await openAdmin(page, `${PATH}/${entry.id}`)
  await toggle(page, "FAQ: Help").click()
  await expect(titles(page)).toHaveText(["A", "Question 2", "Question 3"])

  // Nothing is lost with an empty one. The next one gets the focus.
  await title(page, "Question 2").click()
  await bin(page, "Question 2").click()
  await expect(titles(page)).toHaveText(["A", "Question 2"])
  await expect(prompt(page)).toBeHidden()
  await expect(titles(page).nth(1)).toBeFocused()
  await expect(progress(page)).toHaveText("Saved")
  expect(await stored()).toEqual([a, translated])

  await title(page, "Question 2").click()
  await bin(page, "Question 2").click()
  await expect(prompt(page)).toContainText("Remove this question?")
  await prompt(page).getByRole("button", { name: "Cancel" }).click()
  await expect(prompt(page)).toBeHidden()
  await expect(bin(page, "Question 2")).toBeFocused()
  await expect(titles(page)).toHaveCount(2)
  await bin(page, "Question 2").click()
  await prompt(page).getByRole("button", { name: "Remove" }).click()
  // There is none after it, so the one before.
  await expect(titles(page)).toHaveText(["A"])
  await expect(title(page, "A")).toBeFocused()

  await title(page, "A").click()
  await bin(page, "Question: A").click()
  await expect(prompt(page)).toContainText(
    "Question: A is removed, with its translations."
  )
  await prompt(page).getByRole("button", { name: "Remove" }).click()
  await expect(titles(page)).toHaveCount(0)
  await expect(addQuestion(page)).toBeFocused()
  await expect(progress(page)).toHaveText("Saved")
  expect(await stored()).toEqual([])
  await page.reload()
  await toggle(page, "FAQ: Help").click()
  await expect(addQuestion(page)).toBeVisible()
  await expect(titles(page)).toHaveCount(0)
})

test("a duplicated FAQ has questions of its own", async ({
  page,
  get,
  post,
}) => {
  const { entry } = await post(
    ENTRIES,
    about(faq(question("A"), question("B")))
  )
  const stored = async () =>
    (await get(`${ENTRIES}/${entry.id}`)).entry.draft.blocks
  const [original] = await stored()
  await openAdmin(page, `${PATH}/${entry.id}`)

  await menu(page, "FAQ: Help").click()
  await action(page, "Duplicate").click()
  const copy = toggle(page, "FAQ: Help").nth(1)
  await expect(copy).toBeFocused()
  await copy.click()
  await title(page, "A").click()
  await field(page, "Question").fill("Copy")
  await expect(progress(page)).toHaveText("Saved")

  const [first, second] = await stored()
  expect(first).toEqual(original)
  const [a, b] = second.fields.questions
  expect([a.fields, b.fields]).toEqual([
    { question: "Copy", answer: "A Yes." },
    { question: "B", answer: "B Yes." },
  ])
  const ids = [first, second].flatMap(({ fields }) =>
    fields.questions.map(({ id }: Row) => id)
  )
  expect(new Set(ids).size).toBe(4)
})

test("a refused publish leads to the list, and to each text that is missing", async ({
  page,
  post,
}) => {
  const { entry } = await post(
    ENTRIES,
    about(
      { type: "faq" },
      faq(question("A"), { fields: { question: "B" } }, { fields: {} })
    )
  )
  await openAdmin(page, `${PATH}/${entry.id}`)
  await publishPage(page)

  await expect(problems(page).getByRole("listitem")).toHaveText([
    "FAQ: add a question",
    "FAQ (Help), Question (B): add an answer",
    "FAQ (Help), Question 3: add a question",
    "FAQ (Help), Question 3: add an answer",
  ])
  await expect(editor(page).getByText("3 to fix")).toBeVisible()
  const lead = async (name: string, target: Locator) => {
    await problems(page).getByRole("button", { name, exact: true }).click()
    await expect(target).toBeFocused()
  }

  // To the button that adds one, because there is no field yet.
  await lead("FAQ: add a question", addQuestion(page))
  await expect(list(page)).toHaveAccessibleDescription("Add a question")
  await page.keyboard.press("Enter")
  await page.keyboard.type("Why?")
  await field(page, "Answer").fill("So.")
  await expect(problems(page).getByRole("listitem")).toHaveCount(3)
  await toggle(page, "FAQ: Why\\?").click()

  // Opens the block and the question.
  await lead("FAQ (Help), Question (B): add an answer", field(page, "Answer"))
  await expect(field(page, "Answer")).toHaveAccessibleDescription(
    "Add an answer"
  )
  await page.keyboard.type("Yes.")
  await title(page, "B").click()
  await expect(list(page).getByText("2 to fix")).toBeVisible()
  await lead("FAQ (Help), Question 3: add a question", field(page, "Question"))
  await page.keyboard.type("C")
  await lead("FAQ (Help), Question (C): add an answer", field(page, "Answer"))
  await page.keyboard.type("Yes.")
  await expect(problems(page)).toBeHidden()

  await publishPage(page)
  await expectLive(page, "About")
})

test("after a conflict, the questions that are not saved can be copied", async ({
  page,
  request,
  context,
  get,
  post,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  const { entry } = await post(
    ENTRIES,
    about(faq(question("A"), question("B"), question("C")))
  )
  const [block] = entry.draft.blocks
  const [a, b] = block.fields.questions
  await openAdmin(page, `${PATH}/${entry.id}`)
  await toggle(page, "FAQ: Help").click()
  await title(page, "B").click()
  const theirs = { ...b, fields: { question: "Theirs", answer: "Yes." } }
  await answerOf(
    request.post(`${ENTRIES}/${entry.id}`, {
      data: {
        revision: 1,
        title: "About",
        slug: "about",
        blocks: [{ ...block, fields: { heading: "Help", questions: [theirs, a] } }],
      },
      headers: await addUser(request, "Jane", "Doe"),
    })
  )

  // The refusal comes once all of it is changed.
  const changes = await holdChanges(page)
  await field(page, "Answer").fill("My answer")
  await title(page, "B").focus()
  await page.keyboard.press("Alt+ArrowUp")
  await title(page, "B").click()
  await title(page, "C").click()
  await bin(page, "Question: C").click()
  await prompt(page).getByRole("button", { name: "Remove" }).click()
  await addQuestion(page).click()
  await page.keyboard.type("Mine?")
  await changes.letOneThrough()

  const changed = changesDialog(page).getByRole("listitem")
  await expect(changed).toHaveText([
    /^FAQ, Question \(B\), Answer.*My answer/,
    /^FAQ, Question \(Mine\?\)\s*Added$/,
    /^FAQ, Question \(Mine\?\), Question.*Mine\?/,
    /^FAQ, Question \(C\)\s*Removed$/,
    /^FAQ, Questions\s*Order changed$/,
  ])
  await changesDialog(page).getByRole("button", { name: "Copy both" }).click()
  const copied = await page.evaluate(() => navigator.clipboard.readText())
  expect(copied.replace(/\r\n/g, "\n")).toBe(
    [
      "FAQ, Question (B), Answer\nMy answer",
      "FAQ, Question (Mine?), Question\nMine?",
    ].join("\n\n")
  )

  await changesDialog(page)
    .getByRole("button", { name: "Load Jane Doe’s version" })
    .click()
  await expect(changesDialog(page)).toBeHidden()
  await expect(titles(page)).toHaveText(["Theirs", "A"])
  // It goes on from there.
  await title(page, "A").click()
  await field(page, "Question").fill("Both")
  await changes.letOneThrough()
  await expect(progress(page)).toHaveText("Saved")
  const { draft } = (await get(`${ENTRIES}/${entry.id}`)).entry
  expect(draft.blocks[0].fields.questions).toEqual([
    theirs,
    { ...a, fields: { ...a.fields, question: "Both" } },
  ])
})

test("a full list says why nothing can be added", async ({ page, post }) => {
  const questions = Array.from({ length: 100 }, (_, index) =>
    question(`Q${index + 1}`)
  )
  const { entry } = await post(ENTRIES, about(faq(...questions)))
  await openAdmin(page, `${PATH}/${entry.id}`)
  await toggle(page, "FAQ: Help").click()
  await expect(addQuestion(page)).toBeDisabled()
  await expect(addQuestion(page)).toHaveAccessibleDescription(
    "There can be at most 100 here."
  )
  await addQuestion(page).focus()
  await page.keyboard.press("Enter")
  await expect(titles(page)).toHaveCount(100)
  await title(page, "Q100").click()
  await bin(page, "Question: Q100").click()
  await prompt(page).getByRole("button", { name: "Remove" }).click()
  await expect(titles(page)).toHaveCount(99)
  await expect(addQuestion(page)).toBeEnabled()
})

test("on a phone, a question fits and is large enough for a finger", async ({
  page,
  post,
}) => {
  const long = "Do you also ship to islands that are not in the European Union?"
  const { entry } = await post(
    ENTRIES,
    about(faq(question(long), question("B")))
  )
  await page.setViewportSize(PHONE)
  await openAdmin(page, `${PATH}/${entry.id}`)
  await toggle(page, "FAQ: Help").click()
  const fits = async (...parts: Locator[]) => {
    for (const part of parts) {
      await part.scrollIntoViewIfNeeded()
      const box = (await part.boundingBox())!
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width)
      expect(await tapHeight(part)).toBeGreaterThanOrEqual(44)
    }
  }

  // Both are open, which is when they have a menu and a bin.
  await title(page, long).click()
  await title(page, "B").click()
  const name = `Question: ${long}`
  await fits(
    menu(page, name),
    title(page, long),
    bin(page, name),
    menu(page, "Question: B"),
    title(page, "B"),
    bin(page, "Question: B"),
    addQuestion(page)
  )
  await fits(field(page, "Question").first(), field(page, "Answer").first())
  await menu(page, "Question: B").click()
  await action(page, "Move up").click()
  await expect(titles(page)).toHaveText(["B", long])
  const isTooWide = await editor(page).evaluate(
    (element) => element.scrollWidth > element.clientWidth
  )
  expect(isTooWide).toBe(false)
})
