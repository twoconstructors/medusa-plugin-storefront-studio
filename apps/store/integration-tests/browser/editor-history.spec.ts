/** The history of a page in its editor: its versions, one to look at, and back to it. */
import type { APIRequestContext, Page } from "@playwright/test"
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
  loseNextAnswer,
  PATH,
  prompt,
  publishPage,
  tab,
  tapHeight,
  toggle,
  watchChanges,
} from "./editor"
import { imageCard, IMAGES, storeImage } from "./images"
import { hero, setStorefronts } from "./preview"
import {
  expect,
  openAdmin,
  PHONE,
  setLocales,
  signIn,
  test as base,
  titles,
} from "./test"

const DE = "de-DE"

const test = base.extend<{
  /** Creates a page, publishes it with each content in turn, and gives back its id. */
  publishEach: (...contents: object[]) => Promise<string>
  /** Saves another draft over the one that is stored. */
  saveDraft: (id: string, content: object) => Promise<void>
  /** Changes when a version was published. */
  setDate: (id: string, number: number, date: Date) => Promise<void>
}>({
  publishEach: async ({ post }, use) => {
    await use(async (first, ...others) => {
      let { entry } = await post(ENTRIES, { type: "page", ...about(first) })
      const path = `${ENTRIES}/${entry.id}`
      const publish = async () => {
        const { revision } = entry.draft
        entry = (await post(`${path}/publish`, { revision })).entry
      }
      await publish()
      for (const content of others) {
        const { revision } = entry.draft
        entry = (await post(path, { revision, ...about(content) })).entry
        await publish()
      }
      return entry.id
    })
  },
  saveDraft: async ({ get, post }, use) => {
    await use(async (id, content) => {
      const path = `${ENTRIES}/${id}`
      const { revision } = (await get(path)).entry.draft
      await post(path, { revision, ...about(content) })
    })
  },
  setDate: async ({ sql }, use) => {
    await use(async (id, number, date) => {
      await sql(
        `update storefront_studio_entry_version set created_at = $3
         where entry_id = $1 and number = $2 and status = 'published'`,
        [id, number, date]
      )
    })
  },
})

const about = (content: object) => ({
  title: "About",
  slug: "about",
  ...content,
})
const withHero = (heading: string, more: object = {}) => ({
  blocks: [hero(heading)],
  ...more,
})

const rows = (page: Page) =>
  editor(page).getByRole("tabpanel", { name: "History" }).locator("li")
/** From 0, below the draft, so the newest version is the first. */
const row = (page: Page, index: number) =>
  rows(page)
    .nth(index + 1)
    .getByRole("button")
const draftRow = (page: Page) => rows(page).first().getByRole("button")
const restoreButton = (page: Page) => button(page, "Restore as draft")
const viewing = (page: Page) =>
  editor(page).getByText(/^You’re looking at the version from /)
const frame = (page: Page) => editor(page).frameLocator("iframe")
const shown = (page: Page, text: string) =>
  frame(page).getByRole("heading", { name: text, exact: true })
/** Not the only status here: the list says when it is loading. */
const progress = (page: Page) => editor(page).locator(".sfs-editor-progress")
const replace = (page: Page) =>
  prompt(page).getByRole("button", { name: "Replace draft" })

async function openHistory(page: Page, id: string) {
  await openAdmin(page, `${PATH}/${id}`)
  await tab(page, "History").click()
  await expect(rows(page).nth(1)).toBeVisible()
}

/** What the server answers for the entry now. */
const read = async (request: APIRequestContext, id: string) =>
  (
    await answerOf(
      request.get(`${ENTRIES}/${id}`, { headers: await signIn(request) })
    )
  ).entry

/** Until the version is the draft in the editor. */
async function expectRestored(page: Page, heading: string) {
  await expect(tab(page, "Content")).toBeFocused()
  await expect(tab(page, "Content")).toHaveAttribute("aria-selected", "true")
  await expect(toggle(page, `Hero: ${heading}`)).toBeVisible()
  await expect(restoreButton(page)).toHaveCount(0)
  await expect(shown(page, heading)).toBeVisible()
  await expect(progress(page)).toHaveText("Saved")
}

test("lists the draft and every version, with who and when, and older ones in pages", async ({
  page,
  request,
  sql,
  publishEach,
  setDate,
}) => {
  const id = await publishEach(withHero("One"), withHero("Two"))
  await setDate(id, 1, new Date(2024, 11, 2, 16, 31))
  // Someone else publishes the third, and more than fit in a page come before it.
  const ben = await addUser(request, "Ben", "O'Neil")
  const { entry } = await answerOf(
    request.post(`${ENTRIES}/${id}`, {
      headers: ben,
      data: { revision: 2, ...about(withHero("Three")) },
    })
  )
  await answerOf(
    request.post(`${ENTRIES}/${id}/publish`, {
      headers: ben,
      data: { revision: entry.draft.revision },
    })
  )
  await sql(
    `update storefront_studio_entry_version set number = number + 40
     where entry_id = $1 and number > 1`,
    [id]
  )
  await sql(
    `insert into storefront_studio_entry_version
       (id, entry_id, number, status, revision, title, slug, entry_ids, block_ids, content, created_at)
     select id || n, entry_id, n, status, revision, title, slug, entry_ids, block_ids, content, created_at
     from storefront_studio_entry_version, generate_series(2, 41) as n
     where entry_id = $1 and number = 1`,
    [id]
  )

  await openAdmin(page, `${PATH}/${id}`)
  await tab(page, "History").click()
  await expect(editor(page)).toContainText(
    "Every publish is kept. Restoring one replaces your draft, and visitors see nothing until you publish."
  )
  await expect(rows(page)).toHaveCount(21)
  await expect(draftRow(page)).toHaveText(
    /^DraftEdited by Ben O'Neil, today \d\d:\d\d$/
  )
  await expect(draftRow(page)).toHaveAttribute("aria-pressed", "true")
  await expect(row(page, 0)).toHaveText(/^Today, \d\d:\d\dBen O'NeilLive now$/)
  await expect(row(page, 1)).toHaveText(/^Today, \d\d:\d\dYou$/)
  // Nobody is known to have published these.
  await expect(row(page, 2)).toHaveText("2 December 2024, 16:31")
  await expect(editor(page).getByText("Live now")).toHaveCount(1)

  const older = button(page, "Show older versions")
  await older.click()
  await expect(rows(page)).toHaveCount(41)
  // The keyboard goes on with the first of them.
  await expect(row(page, 20)).toBeFocused()

  // One that fails is told, and the others stay.
  await page.route(`**${ENTRIES}/*/versions?*`, (route) => route.abort())
  await older.click()
  await expect(alert(page)).toContainText("The versions could not be loaded.")
  await expect(rows(page)).toHaveCount(41)
  await page.unroute(`**${ENTRIES}/*/versions?*`)
  await alert(page).getByRole("button", { name: "Try again" }).click()
  await expect(rows(page)).toHaveCount(44)
  await expect(row(page, 40)).toBeFocused()
  await expect(alert(page)).toHaveCount(0)
  await expect(older).toHaveCount(0)
  await expect(row(page, 42)).toHaveText("2 December 2024, 16:31You")
})

test("says that there are none yet, also for a new page", async ({
  page,
  post,
}) => {
  const none = editor(page).getByText("There are no published versions yet.")
  const { entry } = await post(ENTRIES, {
    type: "page",
    ...about(withHero("One")),
  })
  await openAdmin(page, `${PATH}/${entry.id}`)
  await tab(page, "History").click()
  await expect(none).toBeVisible()
  await expect(rows(page)).toHaveText([/^DraftEdited by you, today/])

  await close(page)
  await page.getByRole("link", { name: "Create", exact: true }).click()
  await tab(page, "History").click()
  await expect(none).toBeVisible()
  await expect(rows(page)).toHaveCount(0)

  // It is not said when they could not be loaded.
  await close(page)
  await titles(page).first().click()
  await expect(field(page, "Title")).toHaveValue("About")
  await page.route(`**${ENTRIES}/*/versions?*`, (route) => route.abort())
  await tab(page, "History").click()
  await expect(alert(page)).toContainText("The versions could not be loaded.")
  await expect(none).toHaveCount(0)
  await page.unroute(`**${ENTRIES}/*/versions?*`)
  await alert(page).getByRole("button", { name: "Try again" }).click()
  await expect(none).toBeVisible()
})

test("marks the version that is live, after a publish and after an unpublish", async ({
  page,
  post,
  publishEach,
  saveDraft,
}) => {
  const id = await publishEach(withHero("One"))
  await saveDraft(id, withHero("Two"))
  await openHistory(page, id)
  await expect(rows(page)).toHaveText([
    /^Draft.*Unpublished changes$/,
    /Live now$/,
  ])

  // From the history itself, where the list follows.
  await publishPage(page)
  await expectLive(page, "About")
  await expect(rows(page)).toHaveText([
    /^DraftEdited by you, today \d\d:\d\d$/,
    /YouLive now$/,
    /You$/,
  ])

  // Elsewhere, while the editor is open.
  await post(`${ENTRIES}/${id}/unpublish`, {})
  await tab(page, "Settings").click()
  await tab(page, "History").click()
  await expect(rows(page)).toHaveText([/^Draft/, /You$/, /You$/])
  await expect(editor(page).getByText("Live now")).toHaveCount(0)
})

test("shows a version in the preview, until the draft or another tab is chosen", async ({
  page,
  publishEach,
  saveDraft,
  setDate,
}) => {
  const id = await publishEach(withHero("One", { slug: "first" }), { blocks: [] })
  await saveDraft(id, withHero("Three"))
  await setDate(id, 1, new Date(2024, 11, 2, 16, 31))
  await openAdmin(page, `${PATH}/${id}`)
  await field(page, "Title").fill("About us")
  await expect(progress(page)).toHaveText("Saved")
  await expect(button(page, "Undo")).toBeEnabled()
  await expect(shown(page, "Three")).toBeVisible()
  await tab(page, "History").click()
  await expect(viewing(page)).toHaveCount(0)

  await row(page, 1).click()
  await expect(viewing(page)).toHaveText(
    "You’re looking at the version from 2 December 2024"
  )
  await expect(row(page, 1)).toHaveAttribute("aria-pressed", "true")
  await expect(draftRow(page)).toHaveAttribute("aria-pressed", "false")
  await expect(shown(page, "One")).toBeVisible()
  await expect(editor(page).locator(".sfs-preview-address")).toContainText(
    "/first"
  )
  for (const name of ["Undo", "Redo"]) {
    await expect(button(page, name)).toBeDisabled()
  }
  await button(page, "Undo").hover()
  await expect(page.getByRole("tooltip")).toContainText(
    "You’re looking at an earlier version."
  )
  await page.keyboard.press("Control+z")
  await expect(rows(page)).toHaveCount(3)
  // The draft can be published all the same.
  await expect(button(page, "Publish")).toBeEnabled()

  // In a tab of its own too.
  const opening = page.waitForEvent("popup")
  await button(page, "Open preview in a new tab").click()
  const popup = await opening
  await expect(popup.getByRole("heading", { name: "One" })).toBeVisible()
  await popup.close()

  await row(page, 0).click()
  await expect(viewing(page)).toHaveText(
    /^You’re looking at the version from today \d\d:\d\d$/
  )
  await expect(editor(page).getByText("This version has no blocks.")).toBeVisible()

  await draftRow(page).click()
  await expect(viewing(page)).toHaveCount(0)
  await expect(shown(page, "Three")).toBeVisible()
  await expect(button(page, "Undo")).toBeEnabled()

  await row(page, 1).click()
  await expect(shown(page, "One")).toBeVisible()
  await tab(page, "Content").click()
  await expect(viewing(page)).toHaveCount(0)
  await expect(shown(page, "Three")).toBeVisible()
  await expect(field(page, "Title")).toHaveValue("About us")
  await tab(page, "History").click()
  await expect(draftRow(page)).toHaveAttribute("aria-pressed", "true")
})

test("shows a version in the language and on the storefront that are chosen", async ({
  page,
  get,
  post,
  publishEach,
  saveDraft,
}) => {
  const url = process.env.BROWSER_TEST_STOREFRONT_URL!
  const { sales_channel: other } = await post("/admin/sales-channels", {
    name: "Outlet",
  })
  const { sales_channels: channels } = await get("/admin/sales-channels")
  const main = channels.find(({ id }: { id: string }) => id !== other.id)
  const german = (value: string, original: string) => ({
    blocks: [
      {
        ...hero(original),
        translations: { [DE]: { heading: { value, original } } },
      },
    ],
  })
  await setLocales(get, post, DE)
  try {
    const id = await publishEach(
      { ...german("Eins", "One"), sales_channel_ids: [main.id] },
      german("Zwei", "Two")
    )
    await saveDraft(id, { ...german("Drei", "Three"), sales_channel_ids: [other.id] })
    const site = { url, preview_path: "/preview" }
    await setStorefronts(page, {
      ...site,
      name: "Main shop",
      sales_channel_ids: [main.id],
    })
    await openHistory(page, id)
    await editor(page).getByRole("combobox", { name: "Language" }).click()
    await page.getByRole("option", { name: /^German/ }).click()
    // The draft is on none of them, which the versions were.
    await expect(
      editor(page).getByText("No storefront shows this page")
    ).toBeVisible()
    await row(page, 1).click()
    await expect(shown(page, "Eins")).toBeVisible()
    await row(page, 0).click()
    await expect(shown(page, "Zwei")).toBeVisible()
    await editor(page).getByRole("combobox", { name: "Language" }).click()
    await page.getByRole("option", { name: "Original" }).click()
    await expect(shown(page, "Two")).toBeVisible()
    // It is still the version.
    await expect(viewing(page)).toBeVisible()

    // The other way round.
    await setStorefronts(page, {
      ...site,
      name: "Outlet",
      sales_channel_ids: [other.id],
    })
    await page.reload()
    await tab(page, "History").click()
    // The draft is there now. The test's storefront has no key for its channel.
    await expect(editor(page).locator("iframe")).toBeVisible()
    await row(page, 1).click()
    await expect(
      editor(page).getByText("No storefront shows this version")
    ).toBeVisible()
    await expect(restoreButton(page)).toBeEnabled()
  } finally {
    await setLocales(get, post)
  }
})

test("restores without a question when all of the draft is published", async ({
  page,
  request,
  publishEach,
}) => {
  const id = await publishEach(
    withHero("One", { title: "First" }),
    withHero("Two")
  )
  await openHistory(page, id)
  await expect(field(page, "Title")).toHaveCount(0)
  const sent = watchChanges(page)

  await row(page, 1).click()
  await restoreButton(page).click()
  await expectRestored(page, "One")
  expect(sent).toEqual([`${ENTRIES}/${id}/versions/1/restore`])
  await expect(field(page, "Title")).toHaveValue("First")
  await expect(
    editor(page).getByText("Unpublished changes", { exact: true })
  ).toBeVisible()
  await expect(
    editor(page).getByText(/^The version from today \d\d:\d\d is your draft now\.$/)
  ).toBeAttached()
  // Nothing changes for visitors.
  expect(await read(request, id)).toMatchObject({
    status: "changed",
    live: { title: "About" },
    draft: { title: "First" },
  })

  // It is a draft like any other, and the list to undo starts with it.
  await expect(button(page, "Undo")).toBeDisabled()
  await field(page, "Title").fill("First of all")
  await expect(progress(page)).toHaveText("Saved")
  await button(page, "Undo").click()
  await expect(field(page, "Title")).toHaveValue("First")
  await expect(button(page, "Undo")).toBeDisabled()
  await publishPage(page)
  await expectLive(page, "First")
})

test("asks first when the draft has changes, also those typed a moment ago", async ({
  page,
  request,
  publishEach,
  setDate,
}) => {
  const id = await publishEach(withHero("One"), withHero("Two"))
  await setDate(id, 1, new Date(2024, 11, 2, 16, 31))
  await openAdmin(page, `${PATH}/${id}`)
  await field(page, "Title").fill("About")
  await field(page, "Title").pressSequentially(" us")
  await tab(page, "History").click()
  await row(page, 1).click()
  await restoreButton(page).click()

  await expect(prompt(page)).toHaveAccessibleName("Replace your draft?")
  await expect(prompt(page)).toContainText(
    "Your draft has changes you haven’t published. Restoring the version from 2 December 2024 replaces them.The live page doesn’t change."
  )
  // What was typed is saved by now.
  expect((await read(request, id)).draft.title).toBe("About us")
  await prompt(page).getByRole("button", { name: "Cancel" }).click()
  await expect(prompt(page)).toHaveCount(0)
  await expect(restoreButton(page)).toBeFocused()
  await expect(shown(page, "One")).toBeVisible()
  expect((await read(request, id)).draft.title).toBe("About us")

  await restoreButton(page).click()
  await replace(page).click()
  await expectRestored(page, "One")
  await expect(field(page, "Title")).toHaveValue("About")
  expect((await read(request, id)).live).toMatchObject({ title: "About" })
})

test("knows of a page that is offline whether its draft was ever published", async ({
  page,
  post,
  publishEach,
}) => {
  const id = await publishEach(withHero("One"), withHero("Two"))
  await post(`${ENTRIES}/${id}/unpublish`, {})
  await openHistory(page, id)
  await row(page, 1).click()
  await restoreButton(page).click()
  await expectRestored(page, "One")

  // A restored draft counts as not published, although a version has the same.
  await tab(page, "History").click()
  await row(page, 0).click()
  await restoreButton(page).click()
  await replace(page).click()
  await expectRestored(page, "Two")
})

test("shows at their fields a deleted image and what is outdated in a version", async ({
  page,
  request,
  sql,
  publishEach,
}) => {
  const image = await storeImage(request, "loom.png", { alt: "A loom" })
  const id = await publishEach(
    {
      blocks: [
        hero("One", { image }),
        { type: "testimonial", fields: { quote: "Lovely", author: "Ada" } },
      ],
    },
    withHero("Two")
  )
  await sql(
    `update storefront_studio_entry_version
     set content = jsonb_set(content, '{blocks,1,fields,stars}', '"Five"')
     where entry_id = $1 and number = 1`,
    [id]
  )
  await answerOf(
    request.delete(`${IMAGES}/${image}`, { headers: await signIn(request) })
  )

  await openHistory(page, id)
  await row(page, 1).click()
  await expect(shown(page, "One")).toBeVisible()
  await restoreButton(page).click()
  await expectRestored(page, "One")
  // Also in the bar of the closed block.
  await expect(editor(page).getByText("1 to fix")).toBeVisible()
  await toggle(page, "Hero: One").click()
  await expect(imageCard(page, "Image")).toContainText("Missing image")
  await expect(
    editor(page).getByText("This image doesn’t exist any more.")
  ).toBeVisible()
  await toggle(page, "Hero: One").click()
  await toggle(page, "Testimonial: Lovely").click()
  const left = editor(page).getByRole("group", { name: "Stars", exact: true })
  await expect(left).toContainText("Five")
  await expect(left).toContainText("This field no longer exists.")

  // Another image, or none, settles it at once.
  await toggle(page, "Hero: One").click()
  await button(page, "Remove: Image").click()
  await expect(
    editor(page).getByText("This image doesn’t exist any more.")
  ).toHaveCount(0)
  await expect(progress(page)).toHaveText("Saved")
})

test("someone else's save in between opens the dialog, and nothing is restored", async ({
  page,
  request,
  publishEach,
}) => {
  const id = await publishEach(withHero("One"), withHero("Two"))
  await openHistory(page, id)
  await row(page, 1).click()
  const { revision } = (await read(request, id)).draft
  await answerOf(
    request.post(`${ENTRIES}/${id}`, {
      headers: await addUser(request, "Ben", "O'Neil"),
      data: { revision, ...about(withHero("Theirs")) },
    })
  )

  await restoreButton(page).click()
  await expect(changesDialog(page)).toHaveAccessibleName(
    "Ben O'Neil saved this page while you were editing"
  )
  await expect(changesDialog(page)).toContainText(
    "The version was not restored. Load Ben O'Neil’s version and look at it. You can still restore the other one then."
  )
  // Without it, the notice says the same, and stops another try.
  await page.keyboard.press("Escape")
  await expect(alert(page)).toContainText("The version was not restored.")
  await expect(restoreButton(page)).toBeDisabled()
  await alert(page).getByRole("button", { name: /^Load Ben/ }).click()
  await changesDialog(page).getByRole("button", { name: /^Load Ben/ }).click()

  await expect(changesDialog(page)).toHaveCount(0)
  await expect(shown(page, "Theirs")).toBeVisible()
  await expect(draftRow(page)).toHaveText(
    /^DraftEdited by Ben O'Neil, today \d\d:\d\dUnpublished changes$/
  )
  await expect(draftRow(page)).toHaveAttribute("aria-pressed", "true")
  expect((await read(request, id)).draft.blocks[0].fields.heading).toBe("Theirs")

  await row(page, 1).click()
  await restoreButton(page).click()
  await replace(page).click()
  await expectRestored(page, "One")
})

test("finds out whether a version was restored when the answer is lost", async ({
  page,
  publishEach,
}) => {
  const id = await publishEach(withHero("One"), withHero("Two"))
  await openHistory(page, id)
  const sent = watchChanges(page)
  await loseNextAnswer(page)
  await row(page, 1).click()
  await restoreButton(page).click()
  await expectRestored(page, "One")
  await expect(alert(page)).toHaveCount(0)
  expect(sent).toHaveLength(1)
})

test("changes nothing until it is known whether a version was restored", async ({
  page,
  publishEach,
}) => {
  const id = await publishEach(withHero("One"), withHero("Two"))
  await openHistory(page, id)
  await row(page, 1).click()
  await expect(shown(page, "One")).toBeVisible()
  const sent = watchChanges(page)
  let isLost = false
  await page.route(`**${ENTRIES}/**`, async (route) => {
    if (route.request().url().endsWith("/restore")) {
      isLost = true
      await route.fetch()
    }
    // From then on, there is no connection.
    await (isLost ? route.abort() : route.fallback())
  })

  await restoreButton(page).click()
  await expect(alert(page)).toContainText(
    "The version may be your draft already, but the answer was lost."
  )
  await expect(restoreButton(page)).toBeDisabled()
  await expect(button(page, "Undo")).toBeDisabled()
  await expect(button(page, "Publish")).toBeDisabled()
  await expect(button(page, "Publish")).toHaveAccessibleDescription(
    "It is not known yet whether the version was restored."
  )
  await tab(page, "Content").click()
  const form = editor(page).getByRole("tabpanel", { name: "Content" })
  await expect(form).toHaveAttribute("inert")

  isLost = false
  await alert(page).getByRole("button", { name: "Try again" }).click()
  await expect(alert(page)).toHaveCount(0)
  await expectRestored(page, "One")
  await expect(form).not.toHaveAttribute("inert")
  expect(sent.filter((path) => path.endsWith("/restore"))).toHaveLength(1)
})

test("tries again only when it is told to, after a restore that never arrived", async ({
  page,
  request,
  publishEach,
  saveDraft,
}) => {
  const id = await publishEach(withHero("One"), withHero("Two"))
  await saveDraft(id, withHero("Three"))
  await openHistory(page, id)
  await row(page, 1).click()
  await page.route("**/restore", (route) => route.abort())
  await restoreButton(page).click()
  await replace(page).click()
  await expect(alert(page)).toContainText(
    "The version was not restored. The connection was lost, or the server has a problem. Your draft is as it was. Try again."
  )
  await page.unroute("**/restore")
  expect((await read(request, id)).draft.blocks[0].fields.heading).toBe("Three")

  // From another tab too, with the same question.
  await tab(page, "Content").click()
  await expect(toggle(page, "Hero: Three")).toBeVisible()
  await alert(page).getByRole("button", { name: "Try again" }).click()
  await expect(prompt(page)).toHaveAccessibleName("Replace your draft?")
  await replace(page).click()
  await expectRestored(page, "One")
  await expect(alert(page)).toHaveCount(0)
})

test("restores nothing over a value that is refused", async ({
  page,
  publishEach,
}) => {
  const id = await publishEach(withHero("One"), withHero("Two"))
  await openAdmin(page, `${PATH}/${id}`)
  await tab(page, "Settings").click()
  await field(page, "Address").fill("/no spaces?")
  await expect(progress(page)).toHaveText("Not everything is saved")
  await tab(page, "History").click()
  await row(page, 1).click()
  await expect(restoreButton(page)).toBeDisabled()
  await expect(restoreButton(page)).toHaveAccessibleDescription(
    "A value has an error and is not saved. Correct it first."
  )
  await tab(page, "Settings").click()
  await expect(field(page, "Address")).toHaveValue("/no spaces?")
})

test("restores without a storefront, and with the keyboard alone", async ({
  page,
  publishEach,
  saveDraft,
}) => {
  const id = await publishEach(withHero("One"), withHero("Two"))
  await saveDraft(id, withHero("Three"))
  await setStorefronts(page)
  await openAdmin(page, `${PATH}/${id}`)
  await expect(editor(page).getByText("No preview yet")).toBeVisible()

  await tab(page, "Content").focus()
  // The focus moves a moment after the key.
  for (const name of ["Settings", "History"]) {
    await page.keyboard.press("ArrowRight")
    await expect(tab(page, name)).toBeFocused()
  }
  await expect(rows(page)).toHaveCount(3)
  await expect(async () => {
    await page.keyboard.press("Tab")
    await expect(row(page, 1)).toBeFocused({ timeout: 100 })
  }).toPass()
  await page.keyboard.press("Enter")
  await expect(viewing(page)).toBeVisible()
  await expect(row(page, 1)).toBeFocused()
  await page.keyboard.press("Tab")
  await expect(restoreButton(page)).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(
    prompt(page).getByRole("button", { name: "Cancel" })
  ).toBeFocused()
  await page.keyboard.press("Tab")
  await expect(replace(page)).toBeFocused()
  await page.keyboard.press("Enter")

  await expect(tab(page, "Content")).toBeFocused()
  await expect(toggle(page, "Hero: One")).toBeVisible()
  await expect(viewing(page)).toHaveCount(0)
  await expect(editor(page).getByText("No preview yet")).toBeVisible()
})

test("on a phone, the bar and its button are under the preview", async ({
  page,
  publishEach,
  saveDraft,
}) => {
  await page.setViewportSize(PHONE)
  const id = await publishEach(withHero("One"), withHero("Two"))
  await saveDraft(id, withHero("Three"))
  await openHistory(page, id)
  expect(await tapHeight(row(page, 1))).toBeGreaterThanOrEqual(44)
  expect(await tapHeight(tab(page, "History"))).toBeGreaterThanOrEqual(44)
  await row(page, 1).click()
  await expect(row(page, 1)).toHaveAttribute("aria-pressed", "true")
  await expect(restoreButton(page)).toBeHidden()

  await tab(page, "Preview").click()
  await expect(viewing(page)).toBeVisible()
  await expect(shown(page, "One")).toBeVisible()
  expect(await tapHeight(restoreButton(page))).toBeGreaterThanOrEqual(44)
  const isWide = () =>
    page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    )
  expect(await isWide()).toBe(false)
  await restoreButton(page).click()
  expect(await tapHeight(replace(page))).toBeGreaterThanOrEqual(44)
  await replace(page).click()

  // The form has it, and comes forward.
  await expect(tab(page, "Edit")).toHaveAttribute("aria-selected", "true")
  await expect(tab(page, "Content")).toBeFocused()
  await expect(toggle(page, "Hero: One")).toBeVisible()
  await tab(page, "Preview").click()
  await expect(viewing(page)).toHaveCount(0)
  await expect(shown(page, "One")).toBeVisible()
})
