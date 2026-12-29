/** The history of the site settings: what is different in a version, and back to it. */
import type { Page } from "@playwright/test"
import {
  addUser,
  answerOf,
  changesDialog,
  ENTRIES,
  prompt,
  publishSummary,
  tapHeight,
  watchChanges,
} from "./editor"
import { storeImage } from "./images"
import {
  addLink,
  address,
  alert,
  button,
  expectLive,
  field,
  form,
  links,
  message,
  PATH,
  progress,
  social,
  test as base,
  tooWide,
} from "./settings"
import { expect, openAdmin, PHONE, setLocales } from "./test"

const DE = "de-DE"
const INSTAGRAM = "https://instagram.example.com/linen"

const test = base.extend<{
  /** Publishes the settings with each content in turn, and gives back their id. */
  publishEach: (...contents: object[]) => Promise<string>
}>({
  publishEach: async ({ post }, use) => {
    await use(async (...contents) => {
      let { entry } = await post(ENTRIES, { type: "settings" })
      const path = `${ENTRIES}/${entry.id}`
      for (const content of contents) {
        const { revision } = entry.draft
        entry = (await post(path, { revision, ...content })).entry
        const { revision: saved } = entry.draft
        entry = (await post(`${path}/publish`, { revision: saved })).entry
      }
      return entry.id
    })
  },
})

const named = (site_name: string, fields: object = {}, more: object = {}) => ({
  fields: { site_name, ...fields },
  ...more,
})

const history = (page: Page) => page.getByRole("dialog", { name: "History" })
const rows = (page: Page) => history(page).locator(".sfs-version-row")
/** From 0, below the draft, so the newest version is the first. */
const row = (page: Page, index: number) => rows(page).nth(index + 1)
const draftRow = (page: Page) => rows(page).first()
/** What a restore of the chosen version changes in the draft. */
const differences = (page: Page) =>
  history(page).getByRole("region", {
    name: "What restoring it changes in your draft",
  })
const restoreButton = (page: Page) =>
  history(page).getByRole("button", { name: "Restore as draft" })
const replace = (page: Page) =>
  prompt(page).getByRole("button", { name: "Replace draft" })
const restoredMessage = (page: Page) =>
  form(page).getByText(/^The version from today \d\d:\d\d is your draft now\.$/)

async function openHistory(page: Page) {
  await openAdmin(page, PATH)
  await button(page, "History").click()
  await expect(row(page, 0)).toBeVisible()
}

/** Until the version is the draft in the form. */
async function expectRestored(page: Page, name: string) {
  await expect(history(page)).toHaveCount(0)
  await expect(field(page, "Site name")).toHaveValue(name)
  await expect(progress(page)).toHaveText("Saved")
  await expect(button(page, "History")).toBeFocused()
  await expect(restoredMessage(page)).toBeAttached()
}

test("says that there are no versions yet, and stores nothing", async ({
  page,
  make,
  countSets,
}) => {
  await openAdmin(page, PATH)
  const none = history(page).getByText("There are no published versions yet.")
  await button(page, "History").click()
  await expect(none).toBeVisible()
  await expect(rows(page)).toHaveCount(0)
  await expect(restoreButton(page)).toHaveCount(0)
  await page.keyboard.press("Escape")
  await expect(history(page)).toHaveCount(0)
  await expect(button(page, "History")).toBeFocused()
  expect(await countSets()).toBe(0)

  await make({ site_name: "Baltic" })
  await page.reload()
  await button(page, "History").click()
  await expect(none).toBeVisible()
  await expect(rows(page)).toHaveText([/^DraftEdited by you, today/])
})

test("a version says what is different from the draft", async ({
  page,
  request,
  publishEach,
  get,
  post,
}) => {
  await setLocales(get, post, DE)
  try {
    const logo = await storeImage(request, "logo.png")
    const translations = {
      [DE]: { is_enabled: false, fields: { site_name: { value: "Laden" } } },
    }
    await publishEach(
      named(
        "Shop",
        {
          logo,
          footer_text: "Linen\nsince 1990",
          social_links: [social("instagram", INSTAGRAM)],
        },
        { translations }
      ),
      named(
        "Baltic",
        {
          logo: "",
          footer_text: "",
          social_links: [social("x", "https://x.example.com")],
        },
        { translations: { [DE]: { is_enabled: true, fields: {} } } }
      )
    )
    await openHistory(page)
    await expect(rows(page)).toHaveText([
      /^DraftEdited by you, today \d\d:\d\d$/,
      /^Today, \d\d:\d\dYouLive now$/,
      /^Today, \d\d:\d\dYou$/,
    ])
    await expect(draftRow(page)).toHaveAttribute("aria-pressed", "true")
    await expect(differences(page)).toHaveCount(0)
    await expect(restoreButton(page)).toHaveCount(0)

    await row(page, 0).click()
    await expect(row(page, 0)).toHaveAttribute("aria-pressed", "true")
    await expect(differences(page)).toContainText(
      "Nothing. It is the same as your draft."
    )
    await page.keyboard.press("Escape")

    // What is on the screen is the draft, also what was typed a moment ago.
    await field(page, "Phone").fill("112")
    await button(page, "History").click()
    await row(page, 0).click()
    await expect(differences(page).getByRole("listitem")).toHaveText([
      /^Phone\s*Emptied$/,
    ])
    await row(page, 1).click()
    const items = differences(page).getByRole("listitem")
    for (const text of [
      /^Site name\s*Shop$/,
      /^Logo\s*logo\.png$/,
      /^Footer text\s*Linen\nsince 1990$/,
      /^Phone\s*Emptied$/,
      /^Social link \(Instagram\)\s*Added$/,
      /^Social link \(Instagram\), Link\s*https:\/\/instagram\.example\.com\/linen$/,
      /^Social link \(X\)\s*Removed$/,
      /^Translations \(German\)\s*Switched off$/,
      /^Site name \(German\)\s*Laden$/,
    ]) {
      await expect(items.filter({ hasText: text })).toHaveCount(1)
    }
    await expect(items).toHaveCount(9)

    // Only what is below the one that is chosen.
    await expect(differences(page)).toHaveCount(1)
    await draftRow(page).click()
    await expect(differences(page)).toHaveCount(0)
    await expect(restoreButton(page)).toHaveCount(0)
  } finally {
    await setLocales(get, post)
  }
})

test("restores without a question when all of the draft is published", async ({
  page,
  publishEach,
  stored,
  visit,
}) => {
  const id = await publishEach(
    named("Shop", { social_links: [social("instagram", INSTAGRAM)] }),
    named("Baltic", { social_links: [] })
  )
  await openAdmin(page, PATH)
  await expect(field(page, "Site name")).toHaveValue("Baltic")
  await button(page, "History").click()
  const sent = watchChanges(page)
  await row(page, 1).click()
  await restoreButton(page).click()

  await expectRestored(page, "Shop")
  expect(sent).toEqual([`${ENTRIES}/${id}/versions/1/restore`])
  await expect(address(page, "Instagram")).toHaveValue(INSTAGRAM)
  await expect(form(page).getByText("Unpublished changes")).toBeVisible()
  // Nothing changes for visitors.
  expect((await stored()).draft.fields.site_name).toBe("Shop")
  expect((await visit()).fields.site_name).toBe("Baltic")

  // It is a draft like any other, and the list to undo starts with it.
  await field(page, "Site name").fill("Shop of linen")
  await expect(progress(page)).toHaveText("Saved")
  await page.keyboard.press("ControlOrMeta+z")
  await expect(field(page, "Site name")).toHaveValue("Shop")
  await expect(message(page)).toBeAttached()
  await page.keyboard.press("ControlOrMeta+z")
  await expect(field(page, "Site name")).toHaveValue("Shop")
  await button(page, "Publish").click()
  await publishSummary(page)
  await expectLive(page)
  expect((await visit()).fields.site_name).toBe("Shop")
})

test("asks first when the draft has changes, also those typed a moment ago", async ({
  page,
  publishEach,
  stored,
}) => {
  await publishEach(named("Shop"), named("Baltic"))
  await openAdmin(page, PATH)
  await field(page, "Site name").fill("Mine")
  await button(page, "History").click()
  await row(page, 1).click()
  await restoreButton(page).click()

  await expect(prompt(page)).toHaveAccessibleName("Replace your draft?")
  await expect(prompt(page)).toContainText(
    /Restoring the version from today \d\d:\d\d replaces them\.The live settings don’t change\./
  )
  await prompt(page).getByRole("button", { name: "Cancel" }).click()
  await expect(prompt(page)).toHaveCount(0)
  // The drawer is there again, with the same version.
  await expect(restoreButton(page)).toBeFocused()
  await expect(row(page, 1)).toHaveAttribute("aria-pressed", "true")
  await expect(differences(page).getByRole("listitem")).toHaveText([
    /^Site name\s*Shop$/,
  ])
  await page.keyboard.press("Escape")
  expect((await stored()).draft.fields.site_name).toBe("Mine")

  await button(page, "History").click()
  await row(page, 1).click()
  await restoreButton(page).click()
  await replace(page).click()
  await expectRestored(page, "Shop")
  expect((await stored()).draft.fields.site_name).toBe("Shop")

  // A restored draft counts as not published, although a version has the same.
  await button(page, "History").click()
  await row(page, 0).click()
  await restoreButton(page).click()
  await replace(page).click()
  await expectRestored(page, "Baltic")
})

test("a version that was only asked for is not called the draft", async ({
  page,
  publishEach,
  sql,
}) => {
  const id = await publishEach(named("Shop"), named("Baltic"))
  await sql(
    `update storefront_studio_entry_version set created_at = $2
     where entry_id = $1 and number = 1`,
    [id, new Date(2024, 11, 2, 16, 31)]
  )
  const first = form(page).getByText(
    "The version from 2 December 2024 is your draft now."
  )
  await openHistory(page)
  await row(page, 1).click()
  await restoreButton(page).click()
  await expect(history(page)).toHaveCount(0)
  await expect(field(page, "Site name")).toHaveValue("Shop")
  await expect(first).toBeAttached()

  await button(page, "History").click()
  await row(page, 0).click()
  await restoreButton(page).click()
  await expect(prompt(page)).toBeVisible()
  await expect(restoredMessage(page)).toHaveCount(0)
  await prompt(page).getByRole("button", { name: "Cancel" }).click()
  await expect(prompt(page)).toHaveCount(0)
  await expect(restoredMessage(page)).toHaveCount(0)
  await expect(first).toBeAttached()
})

test("a value that is not saved is told in the form, and nothing is restored", async ({
  page,
  publishEach,
}) => {
  await publishEach(named("Shop"), named("Baltic"))
  await openAdmin(page, PATH)
  await addLink(page).click()
  await address(page, "Instagram").fill("instagram.example.com")
  await expect(address(page, "Instagram")).toHaveAttribute("aria-invalid")
  await button(page, "History").click()
  await row(page, 1).click()
  await expect(restoreButton(page)).toBeDisabled()
  await restoreButton(page).hover()
  await expect(page.getByRole("tooltip")).toContainText(
    "A value has an error and is not saved. Correct it first."
  )
  await expect(
    differences(page)
      .getByRole("listitem")
      .filter({ hasText: /^Social link \(Instagram\)\s*Removed$/ })
  ).toHaveCount(1)
  // Not with Escape, which closes the reason first.
  await history(page).getByRole("button", { name: "Close" }).click()
  await expect(address(page, "Instagram")).toHaveValue("instagram.example.com")
})

test("someone else's save in between opens the dialog, and nothing is restored", async ({
  page,
  request,
  publishEach,
  stored,
}) => {
  const id = await publishEach(named("Shop"), named("Baltic"))
  await openHistory(page)
  await row(page, 1).click()
  await expect(differences(page)).toContainText("Shop")
  const { revision } = (await stored()).draft
  await answerOf(
    request.post(`${ENTRIES}/${id}`, {
      headers: await addUser(request, "Ben", "O'Neil"),
      data: { revision, fields: { site_name: "Theirs" } },
    })
  )

  await restoreButton(page).click()
  await expect(changesDialog(page)).toHaveAccessibleName(
    "Ben O'Neil saved the site settings while you were editing"
  )
  await expect(changesDialog(page)).toContainText(
    "The version was not restored. Load Ben O'Neil’s version and look at it."
  )
  await page.keyboard.press("Escape")
  await expect(alert(page)).toContainText("The version was not restored.")
  await alert(page).getByRole("button", { name: /^Load Ben/ }).click()
  await changesDialog(page).getByRole("button", { name: /^Load Ben/ }).click()
  await expect(changesDialog(page)).toHaveCount(0)
  await expect(field(page, "Site name")).toHaveValue("Theirs")

  await button(page, "History").click()
  await row(page, 1).click()
  await restoreButton(page).click()
  await replace(page).click()
  await expectRestored(page, "Shop")
})

test("nothing can be changed meanwhile, and a lost answer is found out", async ({
  page,
  publishEach,
}) => {
  await publishEach(named("Shop"), named("Baltic"))
  await openHistory(page)
  const sent = watchChanges(page)
  let letThrough = () => {}
  const held = new Promise<void>((resolve) => {
    letThrough = resolve
  })
  await page.route(`**${ENTRIES}/*/versions/1/restore`, async (route) => {
    await held
    await route.fetch()
    await route.abort("connectionreset")
  })
  await row(page, 1).click()
  await restoreButton(page).click()
  await expect(progress(page)).toHaveText("Restoring…")
  await expect(history(page)).toHaveCount(0)
  await expect(form(page).locator("[inert]")).not.toHaveCount(0)
  await expect(button(page, "Publish")).toBeDisabled()

  letThrough()
  await expectRestored(page, "Shop")
  await expect(alert(page)).toHaveCount(0)
  expect(sent).toHaveLength(1)
})

test("a version that fails to load can be loaded again, or restored all the same", async ({
  page,
  publishEach,
}) => {
  await publishEach(named("Shop"), named("Baltic"))
  await openHistory(page)
  const VERSION = `**${ENTRIES}/*/versions/1`
  await page.route(VERSION, (route) => route.abort())
  await row(page, 1).click()
  await expect(differences(page).getByRole("alert")).toContainText(
    "The version could not be loaded, so what is different isn’t shown.",
    { timeout: 30_000 }
  )
  await expect(restoreButton(page)).toBeEnabled()
  await page.unroute(VERSION)
  await differences(page).getByRole("button", { name: "Try again" }).click()
  await expect(differences(page).getByRole("listitem")).toHaveText([
    /^Site name\s*Shop$/,
  ])
})

test("all of it works with the keyboard", async ({ page, publishEach }) => {
  await publishEach(named("Shop"), named("Baltic"))
  await openAdmin(page, PATH)
  await expect(field(page, "Site name")).toHaveValue("Baltic")
  // It is the last one in the header, as drawn.
  await button(page, "Publish").focus()
  await page.keyboard.press("Tab")
  await expect(button(page, "History")).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(row(page, 1)).toBeVisible()
  for (let tries = 0; tries < 10; tries++) {
    if (await row(page, 1).evaluate((one) => one === document.activeElement)) {
      break
    }
    await page.keyboard.press("Tab")
  }
  await expect(row(page, 1)).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(differences(page)).toContainText("Shop")
  await expect(row(page, 1)).toBeFocused()
  await page.keyboard.press("Tab")
  await expect(restoreButton(page)).toBeFocused()
  await page.keyboard.press("Enter")
  await expectRestored(page, "Shop")
})

test.describe("on a phone", () => {
  test.use({ hasTouch: true, viewport: PHONE })

  test("the drawer fits, and a finger can hit all of it", async ({
    page,
    publishEach,
  }) => {
    await publishEach(named(`Shop${"x".repeat(80)}`), named("Baltic"))
    await openAdmin(page, PATH)
    await button(page, "History").tap()
    await row(page, 1).tap()
    await expect(differences(page)).toContainText("Shopxx")
    for (const target of [row(page, 0), row(page, 1), restoreButton(page)]) {
      expect(await tapHeight(target)).toBeGreaterThanOrEqual(44)
    }
    expect(await tooWide(page, ".sfs-settings-history")).toEqual([])
    await expect(restoreButton(page)).toBeInViewport()
    await restoreButton(page).tap()
    await expectRestored(page, `Shop${"x".repeat(80)}`)
  })
})
