import type { Page } from "@playwright/test"
import {
  button,
  close,
  editor,
  expectLive,
  field,
  PATH,
  progress,
  prompt,
  publishPage,
  publishSummary,
  summary,
  tab,
  toggle,
} from "./editor"
import { expect, openAdmin, setLocales, test, titles } from "./test"

const DE = "de-DE"

/** What the bars of the blocks say, from top to bottom. */
const blocks = (page: Page) => page.locator(".sfs-editor .sfs-block-name")
const versions = (page: Page) =>
  editor(page).getByRole("tabpanel", { name: "History" }).getByRole("listitem")
/** The headings of the page in the preview. */
const shown = (page: Page) =>
  editor(page).frameLocator("iframe").getByRole("heading")
async function choose(page: Page, name: string | RegExp) {
  await editor(page).getByRole("combobox", { name: "Language" }).click()
  await page.getByRole("option", { name }).click()
}
async function addHero(page: Page, heading: string, german: string) {
  await button(page, "Add block").click()
  await page.getByRole("button", { name: /^Hero/ }).click()
  await field(page, "Heading").fill(heading)
  await choose(page, /^German/)
  await field(page, "Heading").fill(german)
  await choose(page, "Original")
  await toggle(page, `Hero: ${heading}`).click()
}
async function drag(page: Page, block: string, over: string) {
  const middleOf = async (name: string) => {
    const { x, y, width, height } = (await button(page, `Move ${name}`).boundingBox())!
    return { x: x + width / 2, y: y + height / 2 }
  }
  const from = await middleOf(block)
  const to = await middleOf(over)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 10 })
  await page.mouse.up()
}

test.beforeEach(({ get, post }) => setLocales(get, post, DE))
test.afterEach(({ get, post }) => setLocales(get, post))

test("a page is put in another order for a sale, and is back as it was after it", async ({
  page,
  request,
  sql,
}) => {
  const [{ token }] = await sql(
    "select token from api_key where type = 'publishable' order by created_at limit 1"
  )
  /** The headings that visitors see. */
  const visit = async (locale?: string): Promise<string[]> => {
    const answer = await request.get("/store/content/entries/page/linen", {
      headers: { "x-publishable-api-key": token },
      params: locale ? { locale } : {},
    })
    expect(answer.ok(), await answer.text()).toBe(true)
    const { entry } = await answer.json()
    return entry.blocks.map((block: any) => block.fields.heading)
  }
  const before = ["Woven to last", "Visit us"]
  const beforeInGerman = ["Gewebt für lange", "Besucht uns"]

  await openAdmin(page, PATH)
  await page.getByRole("link", { name: "Create page" }).first().click()
  await field(page, "Title").fill("Linen")
  await addHero(page, "Woven to last", "Gewebt für lange")
  await addHero(page, "Visit us", "Besucht uns")
  await publishPage(page)
  await expectLive(page, "Linen")
  expect(await visit()).toEqual(before)
  expect(await visit(DE)).toEqual(beforeInGerman)

  // Another order, taken back and done again.
  await drag(page, "Hero: Visit us", "Hero: Woven to last")
  await expect(blocks(page)).toHaveText([/Visit us$/, /Woven to last$/])
  await expect(progress(page)).toHaveText("Saved")
  await button(page, "Undo").click()
  await expect(blocks(page)).toHaveText([/Woven to last$/, /Visit us$/])
  await expect(shown(page)).toHaveText(before)
  await button(page, "Redo").click()
  await expect(blocks(page)).toHaveText([/Visit us$/, /Woven to last$/])

  // One block is for Germany only, and the other one is about the sale.
  await button(page, "Hero: Visit us actions").click()
  await page.getByRole("menuitem", { name: "Show in languages" }).click()
  await page.getByRole("menuitemcheckbox", { name: "English" }).click()
  await page.keyboard.press("Escape")
  await expect(page.getByRole("menu")).toHaveCount(0)
  await expect(blocks(page).first()).toHaveText(/shown in German only$/)
  await toggle(page, "Hero: Woven to last").click()
  await field(page, "Heading").fill("Winter sale")

  await button(page, "Publish").click()
  await expect(
    summary(page).getByRole("region", { name: /^Changes/ }).getByRole("listitem")
  ).toHaveText([
    /^Hero.*Visit us.*\s*Shown in German only$/,
    /^Hero.*Winter sale.*\s*Heading changed$/,
    /^Order of the blocks\s*Changed$/,
  ])
  expect(await visit()).toEqual(before)
  await publishSummary(page)
  await expectLive(page, "Linen")
  expect(await visit()).toEqual(["Winter sale"])
  expect(await visit(DE)).toEqual(["Besucht uns", "Gewebt für lange"])
  await close(page)

  // Someone has begun to plan the next sale, when this one is over.
  await titles(page).first().click()
  await field(page, "Title").fill("Linen in spring")
  await expect(progress(page)).toHaveText("Saved")
  await tab(page, "History").click()
  await expect(versions(page)).toHaveText([
    /^DraftEdited by you, today \d\d:\d\dUnpublished changes$/,
    /^Today, \d\d:\d\dYouLive now$/,
    /^Today, \d\d:\d\dYou$/,
  ])
  await expect(shown(page)).toHaveText(["Winter sale"])

  // First a look at the page from before, in both languages.
  await versions(page).last().getByRole("button").click()
  await expect(shown(page)).toHaveText(before)
  await choose(page, /^German/)
  await expect(shown(page)).toHaveText(beforeInGerman)
  await choose(page, "Original")
  await button(page, "Restore as draft").click()
  await expect(prompt(page)).toHaveAccessibleName("Replace your draft?")
  await prompt(page).getByRole("button", { name: "Replace draft" }).click()

  // It is the draft, with its order, its texts and its languages, and not live yet.
  await expect(tab(page, "Content")).toBeFocused()
  await expect(field(page, "Title")).toHaveValue("Linen")
  await expect(blocks(page)).toHaveText([/Woven to last$/, /Visit us$/])
  await expect(shown(page)).toHaveText(before)
  await expect(button(page, "Undo")).toBeDisabled()
  expect(await visit()).toEqual(["Winter sale"])

  await publishPage(page)
  await expectLive(page, "Linen")
  expect(await visit()).toEqual(before)
  expect(await visit(DE)).toEqual(beforeInGerman)

  // The sale stays in the history, for next winter.
  await tab(page, "History").click()
  await expect(versions(page)).toHaveCount(4)
  await versions(page).nth(2).getByRole("button").click()
  await expect(shown(page)).toHaveText(["Winter sale"])
})
