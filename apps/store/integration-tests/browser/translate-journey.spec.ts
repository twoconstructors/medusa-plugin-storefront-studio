import type { Page } from "@playwright/test"
import {
  button,
  close,
  editor,
  ENTRIES,
  expectLive,
  field,
  PATH,
  progress,
  richTextBox,
  tab,
} from "./editor"
import { expect, openAdmin, setLocales, test, titles } from "./test"

const DE = "de-DE"

const selector = (page: Page) =>
  editor(page).getByRole("combobox", { name: "Language" })
async function choose(page: Page, name: string | RegExp) {
  await selector(page).click()
  await page.getByRole("option", { name }).click()
}
const nextMissing = (page: Page) => button(page, "Next missing")
const row = (page: Page) =>
  page.locator("tbody").getByRole("row").filter({ hasText: "Contact" })

test.beforeEach(({ get, post }) => setLocales(get, post, DE))
test.afterEach(({ get, post }) => setLocales(get, post))

test("a page is written, translated and published, and kept up to date", async ({
  page,
  request,
  get,
  post,
  sql,
}) => {
  const [{ token }] = await sql(
    "select token from api_key where type = 'publishable' order by created_at limit 1"
  )
  const visit = async (slug: string) => {
    const answer = await request.get(`/store/content/entries/page/${slug}`, {
      headers: { "x-publishable-api-key": token },
      params: { locale: DE },
    })
    return answer.ok() ? (await answer.json()).entry : answer.status()
  }

  // Written in the original.
  await openAdmin(page, PATH)
  await page.getByRole("link", { name: "Create page" }).first().click()
  await field(page, "Title").fill("Contact")
  await button(page, "Add block").click()
  await page.getByRole("button", { name: /^Rich text/ }).click()
  await richTextBox(page).fill("Write to us")
  await expect(progress(page)).toHaveText("Saved")
  await close(page)
  await expect(titles(page)).toHaveText(["Contact"])
  await expect(row(page)).toContainText("Not started")

  // Translated from one missing text to the next, with an address of its own.
  await titles(page).first().click()
  await choose(page, /^German\s*2 missing$/)
  await nextMissing(page).click()
  await expect(field(page, "Title")).toBeFocused()
  await page.keyboard.type("Kontakt")
  await nextMissing(page).click()
  await expect(richTextBox(page)).toBeFocused()
  await page.keyboard.type("Schreibt uns")
  await expect(nextMissing(page)).toBeDisabled()
  await expect(
    editor(page).frameLocator("iframe").getByText("Schreibt uns")
  ).toBeVisible()
  await tab(page, "Settings").click()
  await field(page, "German").fill("kontakt")
  await button(page, "Publish").click()
  await expectLive(page, "Contact")
  expect(await visit("contact")).toBe(404)
  const german = await visit("kontakt")
  expect(german.title).toBe("Kontakt")
  expect(JSON.stringify(german.blocks)).toContain("Schreibt uns")

  // The original goes on, and the translation follows.
  await choose(page, "Original")
  await tab(page, "Content").click()
  await field(page, "Title").fill("Contact us")
  await choose(page, /^German\s*1 out of date$/)
  await button(page, "Still correct: Title").click()
  await expect(
    editor(page).getByRole("region", { name: /^Translation into/ })
  ).not.toContainText("out of date")
  await expect(progress(page)).toHaveText("Saved")

  // Meanwhile someone changed it in Medusa, which visitors have at once.
  const { entries } = await get(ENTRIES)
  const { translations } = await get(
    `/admin/translations?reference_id=${entries[0].id}&locale_code=${DE}`
  )
  await post("/admin/translations/batch", {
    update: [{ id: translations[0].id, translations: { title: "Kontakt!" } }],
  })
  expect((await visit("kontakt")).title).toBe("Kontakt!")
  await button(page, "Publish").click()
  await editor(page)
    .getByRole("region", { name: "Fix 1 thing to publish" })
    .getByRole("button")
    .click()
  await button(page, "Use the live text: Title").click()
  await expect(field(page, "Title")).toHaveValue("Kontakt!")
  await field(page, "Title").fill("Kontakt zu uns")
  await button(page, "Publish").click()
  await expectLive(page, "Contact us")
  expect((await visit("kontakt")).title).toBe("Kontakt zu uns")

  await expect(richTextBox(page)).toHaveText("Schreibt uns")
  await close(page)
  await expect(row(page)).toContainText("All ready")
  await page.goto(`/app${PATH}?translations=ready`)
  await expect(titles(page)).toHaveText(["Contact us"])
})
