/** The site settings in the store's other languages, and Medusa's edits of them. */
import type { Page } from "@playwright/test"
import { prompt, publishSummary, summary, tapHeight } from "./editor"
import { picker, pickerButton, storeImage, tile } from "./images"
import {
  addLink,
  address,
  button,
  expectLive,
  field,
  form,
  group,
  lines,
  links,
  message,
  PATH,
  problems,
  progress,
  social,
  test as base,
  tooWide,
} from "./settings"
import { expect, openAdmin, PHONE, setLocales } from "./test"

const DE = "de-DE"
const LV = "lv-LV"
const INSTAGRAM = "https://instagram.example.com/linen"
const INSTAGRAM_DE = "https://instagram.example.com/leinen"

const test = base.extend<{
  /** Changes texts of the settings, or of their first link, as Medusa's screen does. */
  editInMedusa: (
    id: string,
    row: "settings" | "social_link",
    texts: Record<string, string>,
    locale?: string
  ) => Promise<void>
}>({
  editInMedusa: async ({ get, post, sql }, use) => {
    await use(async (id, row, texts, locale = DE) => {
      const [{ id: reference_id }] = await sql(
        `select id from storefront_studio_${row} where entry_id = $1`,
        [id]
      )
      const { translations } = await get(
        `/admin/translations?reference_id=${reference_id}&locale_code=${locale}`
      )
      await post("/admin/translations/batch", {
        update: [{ id: translations[0].id, translations: texts }],
      })
    })
  },
})

/** Texts of the settings themselves, for `make`. */
const translated = (texts: Record<string, string>, more: object = {}) => ({
  fields: Object.fromEntries(
    Object.entries(texts).map(([name, value]) => [name, { value }])
  ),
  ...more,
})

const selector = (page: Page) =>
  form(page).getByRole("combobox", { name: "Language" })
const option = (page: Page, name: string | RegExp) =>
  page.getByRole("option", { name })
async function choose(page: Page, name: string | RegExp) {
  await selector(page).click()
  await option(page, name).click()
  // Until then, the keys go to the list that is closing.
  await expect(selector(page)).toBeFocused()
}
const translation = (page: Page) =>
  form(page).getByRole("region", { name: /^Translation into/ })
/** A field of the settings in German, with its original and its mark. */
const german = (page: Page, name: string) =>
  form(page).locator(`[data-path="translations.${DE}.fields.${name}"]`)
const next = (page: Page) => button(page, "Next missing")
const languages = (page: Page) =>
  summary(page).getByRole("region", { name: "Languages" })
const languageSwitch = (page: Page, name: string) =>
  languages(page).getByRole("switch", { name })
const notice = (page: Page) =>
  form(page).getByRole("region", { name: "Texts changed in Medusa" })
/** The two versions of a text, by the label of its field. */
const versions = (page: Page, name: string) =>
  form(page).getByRole("group", { name, exact: true })

test("a store without other languages has none to choose", async ({
  page,
  makeLive,
}) => {
  await makeLive({ site_name: "Baltic" })
  await openAdmin(page, PATH)
  await expect(field(page, "Site name")).toHaveValue("Baltic")
  await expect(selector(page)).toHaveCount(0)
  // There is nothing to switch either, so there is nothing to publish.
  await expect(button(page, "Publish")).toBeDisabled()

  await field(page, "Phone").fill("112")
  await button(page, "Publish").click()
  await expect(lines(page)).toHaveText([/^Phone\s*Changed$/])
  await expect(languages(page)).toHaveCount(0)
})

test.describe("with other languages", () => {
  test.beforeEach(({ get, post }) => setLocales(get, post, DE, LV))
  test.afterEach(({ get, post }) => setLocales(get, post))

  test("a text, a link and an image are translated, beside their originals", async ({
    page,
    request,
    make,
    stored,
    visit,
  }) => {
    const logo = await storeImage(request, "logo.png")
    const other = await storeImage(request, "logo-de.png", { alt: "Leinen" })
    await make({
      site_name: "Baltic Linen",
      logo,
      announcement: "Free shipping",
      seo_title: "Linen for every day",
      social_links: [social("instagram", INSTAGRAM), social("x", "https://x.example.com")],
    })
    await openAdmin(page, PATH)
    await expect(selector(page)).toHaveText("Original (English)")
    await selector(page).click()
    await expect(page.getByRole("option")).toHaveText([
      "Original (English)",
      /^German\s*3 missing$/,
      /^Latvian\s*3 missing$/,
    ])
    await option(page, /^German/).click()
    await expect(selector(page)).toHaveText("German")
    await expect(translation(page)).toContainText("0 of 3 texts translated")
    // It says where the rest is, which only the original has.
    await expect(translation(page)).toContainText(
      "Missing texts show in English. Social links are the same in every language, so add or remove them, or choose their network, in the original."
    )
    await expect(addLink(page)).toHaveCount(0)
    await expect(form(page).getByRole("combobox")).toHaveCount(1)
    await expect(button(page, "Remove Instagram")).toHaveCount(0)

    await expect(german(page, "site_name")).toContainText("English: Baltic Linen")
    await expect(german(page, "site_name")).toContainText("Missing")
    await field(page, "Site name").fill("Baltisches Leinen")
    await expect(german(page, "site_name")).toContainText("Translated")
    // Under its heading, as in the original.
    await expect(
      group(page, "Announcement").getByRole("textbox", { name: "Text" })
    ).toHaveAccessibleDescription(/English: Free shipping/)
    await field(page, "Text").fill("Kostenloser Versand")
    await expect(german(page, "footer_text")).toContainText("Empty in English")
    await next(page).click()
    await expect(field(page, "Title")).toBeFocused()
    await page.keyboard.type("Leinen für jeden Tag")
    await expect(translation(page)).toContainText("3 of 3 texts translated")
    await expect(next(page)).toBeDisabled()

    await expect(links(page)).toHaveCount(2)
    await expect(links(page).first()).toContainText(
      `Instagram address${INSTAGRAM}, same as in English`
    )
    await button(page, "Change Instagram address").click()
    await expect(address(page, "Instagram")).toBeFocused()
    await page.keyboard.type("instagram.example.com")
    await expect(address(page, "Instagram")).toHaveAccessibleDescription(
      /Start the link with https/
    )
    await selector(page).click()
    await expect(option(page, /^German/)).toContainText("Not saved")
    await page.keyboard.press("Escape")
    await address(page, "Instagram").fill(INSTAGRAM_DE)

    await expect(german(page, "logo")).toContainText("Same as in English")
    await button(page, "Change Logo").click()
    await tile(page, "logo-de.png").click()
    await pickerButton(page, "Use image").click()
    await expect(picker(page)).toBeHidden()
    await expect(german(page, "logo")).toContainText("English: logo.png")

    const { fields, translations } = (await stored()).draft
    expect(fields).toMatchObject({ site_name: "Baltic Linen", logo })
    expect(translations).toEqual({
      [DE]: expect.objectContaining({
        is_enabled: true,
        fields: {
          site_name: { value: "Baltisches Leinen", original: "Baltic Linen" },
          announcement: { value: "Kostenloser Versand", original: "Free shipping" },
          seo_title: {
            value: "Leinen für jeden Tag",
            original: "Linen for every day",
          },
          logo: { value: other, original: logo },
        },
      }),
    })
    expect(fields.social_links.map((link: any) => link.translations)).toEqual([
      { [DE]: { link: { value: INSTAGRAM_DE, original: INSTAGRAM } } },
      {},
    ])

    // The original and the other language are as they were.
    await choose(page, /^Latvian/)
    await expect(field(page, "Site name")).toHaveValue("")
    await choose(page, "Original")
    await expect(field(page, "Site name")).toHaveValue("Baltic Linen")
    await expect(address(page, "Instagram")).toHaveValue(INSTAGRAM)
    await expect(addLink(page)).toBeVisible()

    await button(page, "Publish").click()
    await expect(languages(page)).toContainText("All 3 texts translated")
    await expect(languages(page)).toContainText(
      "Not started, so every text shows in English"
    )
    await publishSummary(page)
    await expectLive(page)
    expect((await visit(DE)).fields).toMatchObject({
      site_name: "Baltisches Leinen",
      announcement: "Kostenloser Versand",
      logo: { alt: "Leinen" },
      social_links: [
        { fields: { network: "instagram", link: { url: INSTAGRAM_DE } } },
        { fields: { network: "x", link: { url: "https://x.example.com" } } },
      ],
    })
    expect((await visit(LV)).fields.site_name).toBe("Baltic Linen")
  })

  test("a translation is out of date when its original changes", async ({
    page,
    make,
    stored,
  }) => {
    await make(
      { site_name: "Shop", footer_text: "Since 1990" },
      {
        translations: {
          [DE]: translated({ site_name: "Laden", footer_text: "Seit 1990" }),
        },
      }
    )
    await openAdmin(page, PATH)
    await field(page, "Site name").fill("Store")
    await field(page, "Footer text").fill("Since 1991")
    await selector(page).click()
    await expect(option(page, /^German/)).toHaveText(/2 out of date$/)
    await option(page, /^German/).click()

    await expect(german(page, "site_name")).toContainText("Out of date")
    await expect(german(page, "site_name")).toContainText(
      "English: Store (was “Shop”)"
    )
    await button(page, "Still correct: Site name").click()
    await expect(field(page, "Site name")).toBeFocused()
    await expect(german(page, "site_name")).toContainText("Translated")
    await field(page, "Footer text").fill("Seit 1991")
    await expect(translation(page)).toContainText("2 of 2 texts translated")
    await expect(translation(page)).not.toContainText("out of date")
    expect((await stored()).draft.translations[DE].fields).toEqual({
      site_name: { value: "Laden", original: "Store" },
      footer_text: { value: "Seit 1991", original: "Since 1991" },
    })

    // An emptied one is missing again.
    await field(page, "Footer text").fill("")
    await expect(german(page, "footer_text")).toContainText("Missing")
    expect(
      (await stored()).draft.translations[DE].fields
    ).not.toHaveProperty("footer_text")
  })

  test("a language is switched in the summary, also when nothing else changed", async ({
    page,
    makeLive,
    stored,
    visit,
  }) => {
    await makeLive(
      { site_name: "Shop" },
      { translations: { [DE]: translated({ site_name: "Laden" }) } }
    )
    expect((await visit(DE)).fields.site_name).toBe("Laden")
    await openAdmin(page, PATH)
    await button(page, "Publish").click()
    const publish = summary(page).getByRole("button", {
      name: "Publish",
      exact: true,
    })
    await expect(publish).toBeDisabled()
    await expect(languages(page)).toContainText(
      "A language you turn off shows the original settings."
    )
    await expect(languageSwitch(page, "German")).toBeChecked()
    await languageSwitch(page, "German").click()
    await expect(languages(page)).toContainText("Switched off")
    expect((await stored()).draft.translations[DE].is_enabled).toBe(true)
    await publish.click()
    await expectLive(page)

    // Its texts stay, and visitors get the original.
    const { translations } = (await stored()).draft
    expect(translations[DE]).toMatchObject({
      is_enabled: false,
      fields: { site_name: { value: "Laden" } },
    })
    expect(await visit(DE)).toMatchObject({
      locale: null,
      fields: { site_name: "Shop" },
    })
    await selector(page).click()
    await expect(option(page, /^German/)).toHaveText(/Off$/)
    await option(page, /^German/).click()
    await expect(translation(page)).toContainText(
      "The settings are off in German, so visitors see the original ones there. You can turn them on when you publish."
    )
    await expect(field(page, "Site name")).toHaveValue("Laden")

    // It is a change like any other, so an undo takes it back.
    await choose(page, "Original")
    await page.keyboard.press("ControlOrMeta+z")
    await expect(message(page)).toHaveText(
      "Undone. Translations (German): Switched on"
    )
    await expect(selector(page)).toHaveText("German")
    await expect(translation(page)).not.toContainText("are off")
    await button(page, "Publish").click()
    await expect(languageSwitch(page, "German")).toBeChecked()
    await publishSummary(page)
    await expectLive(page)
    expect((await visit(DE)).fields.site_name).toBe("Laden")
  })

  test("an undo leads to the language where the change was", async ({
    page,
    make,
    stored,
  }) => {
    await make({
      site_name: "Shop",
      social_links: [social("instagram", INSTAGRAM), social("x", "")],
    })
    await openAdmin(page, PATH)
    await button(page, "Remove X").click()
    await prompt(page).getByRole("button", { name: "Remove" }).click()
    await expect(links(page)).toHaveCount(1)
    await choose(page, /^German/)
    await field(page, "Site name").fill("Laden")
    await button(page, "Change Instagram address").click()
    await address(page, "Instagram").fill(INSTAGRAM_DE)
    await choose(page, "Original")
    await field(page, "Phone").fill("112")
    await expect(progress(page)).toHaveText("Saved")
    await choose(page, /^Latvian/)

    const undo = () => page.keyboard.press("ControlOrMeta+z")
    await undo()
    await expect(selector(page)).toHaveText("Original (English)")
    await expect(field(page, "Phone")).toBeFocused()
    await undo()
    await expect(selector(page)).toHaveText("German")
    await expect(message(page)).toHaveText(
      "Undone. Social link (Instagram), Link (German): Emptied"
    )
    await undo()
    await expect(field(page, "Site name")).toHaveValue("")
    await expect(field(page, "Site name")).toBeFocused()
    // A link itself is only in the original.
    await undo()
    await expect(selector(page)).toHaveText("Original (English)")
    await expect(links(page)).toHaveCount(2)
    await expect(address(page, "X")).toBeFocused()

    await page.keyboard.press("ControlOrMeta+Shift+z")
    await page.keyboard.press("ControlOrMeta+Shift+z")
    await expect(selector(page)).toHaveText("German")
    await expect(field(page, "Site name")).toHaveValue("Laden")
    expect(
      (await stored()).draft.translations[DE].fields.site_name.value
    ).toBe("Laden")
  })

  test("a text that was changed in Medusa has its choice in its field", async ({
    page,
    makeLive,
    editInMedusa,
    stored,
    visit,
  }) => {
    const id = await makeLive(
      {
        site_name: "Shop",
        phone: "112",
        social_links: [
          social("instagram", INSTAGRAM, {
            translations: { [DE]: { link: { value: INSTAGRAM_DE } } },
          }),
        ],
      },
      {
        translations: {
          [DE]: translated({ site_name: "Laden", phone: "113" }),
        },
      }
    )
    await editInMedusa(id, "settings", { site_name: "Markt", phone: "114" })
    const medusas = "https://instagram.example.com/markt"
    await editInMedusa(id, "social_link", { link: medusas })
    await openAdmin(page, PATH)

    // The original only counts them, and leads to the first.
    await expect(notice(page)).toContainText(
      "3 texts were changed in Medusa’s translation screen (German)."
    )
    await expect(versions(page, "Site name")).toHaveCount(0)
    await expect(field(page, "Site name")).toHaveValue("Shop")
    await button(page, "Next change").click()
    await expect(selector(page)).toHaveText("German")
    await expect(button(page, "Keep the draft: Site name")).toBeFocused()
    const name = versions(page, "Site name")
    await expect(name).toContainText("Two versions")
    await expect(name).toContainText("English: Shop")
    await expect(name).toContainText("In this draftLaden")
    await expect(name).toContainText("Live nowMarkt")
    await expect(field(page, "Site name")).toHaveCount(0)

    await page.keyboard.press("Enter")
    await expect(field(page, "Site name")).toBeFocused()
    await expect(field(page, "Site name")).toHaveValue("Laden")
    await button(page, "Use the live text: Phone").click()
    await expect(field(page, "Phone")).toHaveValue("114")

    // It stops the publish, and the list leads to it from the original too.
    await choose(page, "Original")
    await button(page, "Publish").click()
    await publishSummary(page)
    await expect(problems(page)).toBeFocused()
    await expect(problems(page).getByRole("listitem")).toHaveCount(1)
    await problems(page).getByRole("button", { name: /Instagram/ }).click()
    await expect(selector(page)).toHaveText("German")
    await expect(
      button(page, "Keep the draft: Instagram address")
    ).toBeFocused()
    await button(page, "Use the live text: Instagram address").click()
    await expect(address(page, "Instagram")).toHaveValue(medusas)
    await expect(notice(page)).toBeHidden()
    await expect(problems(page)).toBeHidden()

    const { fields, translations } = (await stored()).draft
    expect(translations[DE].fields).toEqual({
      site_name: { value: "Laden", original: "Shop", replaces: "Markt" },
      phone: { value: "114", original: "112" },
    })
    expect(fields.social_links[0].translations[DE].link.value).toBe(medusas)
    await button(page, "Publish").click()
    await publishSummary(page)
    await expectLive(page)
    expect((await visit(DE)).fields).toMatchObject({
      site_name: "Laden",
      phone: "114",
      social_links: [{ fields: { link: { url: medusas } } }],
    })
  })

  test("one in a language that the store has removed is above the original", async ({
    page,
    get,
    post,
    makeLive,
    editInMedusa,
  }) => {
    const id = await makeLive(
      { site_name: "Shop" },
      { translations: { [LV]: translated({ site_name: "Veikals" }) } }
    )
    await editInMedusa(id, "settings", { site_name: "Tirgus" }, LV)
    await setLocales(get, post, DE)
    await openAdmin(page, PATH)

    const other = form(page).getByRole("region", {
      name: "Texts in other languages",
    })
    await expect(other).toContainText("Veikals")
    await expect(other).toContainText("Tirgus")
    await choose(page, /^German/)
    await expect(other).toHaveCount(0)
    await choose(page, "Original")
    await other.getByRole("button", { name: /^Keep the draft: Site name/ }).click()
    await expect(other).toHaveCount(0)
    await button(page, "Publish").click()
    await publishSummary(page)
    await expectLive(page)
  })

  test("languages that fail to load can be loaded again", async ({
    page,
    makeLive,
  }) => {
    await makeLive({ site_name: "Shop" })
    const LANGUAGES = "**/admin/content/languages"
    await page.route(LANGUAGES, (route) => route.abort())
    await openAdmin(page, PATH)
    await expect(field(page, "Site name")).toHaveValue("Shop")
    const load = button(page, "Load languages")
    // The dashboard tries a few times by itself first.
    await expect(load).toBeVisible({ timeout: 20_000 })
    await page.unroute(LANGUAGES)
    await load.click()
    await expect(selector(page)).toHaveText("Original (English)")
  })

  test.describe("on a phone", () => {
    test.use({ hasTouch: true, viewport: PHONE })

    test("a language fits, and a finger can hit all of it", async ({
      page,
      makeLive,
      editInMedusa,
    }) => {
      const id = await makeLive(
        {
          site_name: `Baltic${"x".repeat(80)}`,
          footer_text: "Since 1990",
          social_links: [
            social("instagram", `${INSTAGRAM}/${"y".repeat(80)}`),
          ],
        },
        { translations: { [DE]: translated({ footer_text: "Seit 1990" }) } }
      )
      await editInMedusa(id, "settings", { footer_text: "z".repeat(90) })
      await openAdmin(page, PATH)
      await selector(page).tap()
      await option(page, /^German/).tap()

      await expect(versions(page, "Footer text")).toBeVisible()
      expect(await tooWide(page, ".sfs-settings")).toEqual([])
      for (const target of [
        selector(page),
        button(page, "Publish"),
        button(page, "History"),
        next(page),
        button(page, "Next change"),
        button(page, "Keep the draft: Footer text"),
        button(page, "Change Instagram address"),
      ]) {
        expect(await tapHeight(target)).toBeGreaterThanOrEqual(44)
      }
      await button(page, "Change Instagram address").tap()
      await expect(address(page, "Instagram")).toBeFocused()
      await expect(address(page, "Instagram")).toBeInViewport()
    })
  })
})
