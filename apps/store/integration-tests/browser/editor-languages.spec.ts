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
  publishPage,
  tab,
  tapHeight,
} from "./editor"
import {
  expect,
  openAdmin,
  PHONE,
  setLocales,
  test as base,
} from "./test"

const DE = "de-DE"
const LV = "lv-LV"

const test = base.extend<{
  /** Creates a page, and gives back its id. */
  create: (draft: object) => Promise<string>
  /** Also publishes it. */
  createLive: (draft: object) => Promise<string>
  /** Gives back the draft that is stored. */
  draftOf: (id: string) => Promise<any>
  /**
   * The title that a visitor gets at an address, or as the homepage with `null`.
   * The status without a page.
   */
  visit: (slug: string | null, locale?: string) => Promise<string | number>
}>({
  create: async ({ post }, use) => {
    await use(
      async (draft) =>
        (await post(ENTRIES, { type: "page", ...draft })).entry.id
    )
  },
  createLive: async ({ create, post }, use) => {
    await use(async (draft) => {
      const id = await create(draft)
      await post(`${ENTRIES}/${id}/publish`, { revision: 1 })
      return id
    })
  },
  draftOf: async ({ get }, use) => {
    await use(async (id) => (await get(`${ENTRIES}/${id}`)).entry.draft)
  },
  visit: async ({ request, sql }, use) => {
    // The one that is there from the start, for the only sales channel.
    const [{ token }] = await sql(
      "select token from api_key where type = 'publishable' order by created_at limit 1"
    )
    await use(async (slug, locale) => {
      const path = slug === null ? "home" : `entries/page/${slug}`
      const answer = await request.get(`/store/content/${path}`, {
        headers: { "x-publishable-api-key": token },
        params: locale === undefined ? {} : { locale },
      })
      return answer.ok()
        ? (await answer.json()).entry.title
        : answer.status()
    })
  },
})

const ABOUT = { title: "About", slug: "about" }
const TEAM = "“Team” already uses this address"
/** Below the original's address, which a language has above its own. */
const SAME = "Same address as in English"
const OWN = "Leave it empty to use the same address as in English"

const problems = (page: Page) =>
  editor(page).getByRole("region", { name: /^Fix \d+ things? to publish$/ })
const section = (page: Page, name: string) =>
  editor(page).getByRole("region", { name, exact: true })
const languageSwitch = (page: Page, language: string) =>
  editor(page).getByRole("switch", {
    name: `Show this page in ${language}`,
    exact: true,
  })
const selector = (page: Page) =>
  editor(page).getByRole("combobox", { name: "Language" })
const option = (page: Page, name: string) =>
  page.getByRole("option", { name: new RegExp(`^${name}`) })
async function choose(page: Page, name: string) {
  await selector(page).click()
  await option(page, name).click()
}
async function openSettings(page: Page, id: string) {
  await openAdmin(page, `${PATH}/${id}`)
  await tab(page, "Settings").click()
}

test.describe("with other languages", () => {
  test.beforeEach(({ get, post }) => setLocales(get, post, DE, LV))
  test.afterEach(({ get, post }) => setLocales(get, post))

  test("a language gets an address of its own, and loses it when it is emptied", async ({
    page,
    createLive,
    draftOf,
    visit,
  }) => {
    await createLive({
      title: "Team",
      slug: "team",
      translations: { [DE]: { slug: "wir" }, [LV]: { slug: "mes" } },
    })
    const id = await createLive(ABOUT)
    await openSettings(page, id)
    const german = field(page, "German")
    const addresses = section(page, "Address").getByRole("textbox")
    await expect(addresses).toHaveCount(1)
    await expect(field(page, "English")).toHaveValue("/about")
    await expect(editor(page).getByRole("radiogroup")).toHaveCount(0)
    await choose(page, "German")
    await expect(addresses).toHaveCount(1)
    await expect(german).toHaveValue("")
    await expect(german).toHaveAttribute("placeholder", "/about")
    await expect(german).toHaveAccessibleDescription(`English: /about ${SAME}`)

    // Team has it in German, and the next one only in Latvian.
    await german.fill("/wir")
    await expect(german).toHaveAccessibleDescription(`English: /about ${TEAM}`)
    await expect(german).toHaveAttribute("aria-invalid", "true")
    // The form shows it already, and the list of languages says it too.
    await expect(problems(page)).toHaveCount(0)
    await selector(page).click()
    await expect(option(page, "German")).toHaveText(/Address in use$/)
    await expect(option(page, "Latvian")).toHaveText(/1 missing$/)
    await option(page, "Latvian").click()
    await expect(field(page, "Latvian")).not.toHaveAttribute("aria-invalid")
    // From another language, it is a click away.
    await problems(page)
      .getByRole("button", { name: `Address (German): ${TEAM}` })
      .click()
    await expect(selector(page)).toHaveText("German")
    await expect(german).toBeFocused()
    await expect(problems(page)).toHaveCount(0)
    await german.fill("mes")
    await expect(german).toHaveValue("/mes")
    await expect(progress(page)).toHaveText("Saved")
    await expect(german).toHaveAccessibleDescription(`English: /about ${OWN}`)
    expect((await draftOf(id)).translations[DE].slug).toBe("mes")

    // Not saved, and the language says so in the list.
    await german.fill("über uns")
    await expect(german).toHaveAccessibleDescription(/Use only lower-case/)
    await expect(progress(page)).toHaveText("Not everything is saved")
    await selector(page).click()
    await expect(page.getByRole("option", { name: /^German/ })).toHaveText(
      /Not saved$/
    )
    await page.keyboard.press("Escape")
    await german.fill("mes")

    await publishPage(page)
    await expectLive(page, "About")
    expect(await visit("mes", DE)).toBe("About")
    expect(await visit("about", DE)).toBe(404)
    expect(await visit("mes", LV)).toBe("Team")
    expect(await visit("about", LV)).toBe("About")

    await german.fill("")
    await expect(german).toHaveAccessibleDescription(`English: /about ${SAME}`)
    // The placeholder is what an empty one means.
    await choose(page, "Original")
    await field(page, "English").fill("us")
    await choose(page, "German")
    await expect(german).toHaveAttribute("placeholder", "/us")
    await publishPage(page)
    await expectLive(page, "About")
    expect(await visit("us", DE)).toBe("About")
    expect(await visit("mes", DE)).toBe(404)
  })

  test("a page that was never published has only the address of a language in Settings", async ({
    page,
    create,
    createLive,
  }) => {
    await createLive({
      title: "Team",
      slug: "team",
      translations: { [DE]: { slug: "about" } },
    })
    await openAdmin(page, `${PATH}/${await create(ABOUT)}`)
    await expect(field(page, "Address")).toHaveValue("/about")
    await tab(page, "Settings").click()
    await expect(
      section(page, "Search engines and sharing")
    ).toBeVisible()
    await expect(section(page, "Address")).toHaveCount(0)

    // Free in the original, so only German needs another one.
    await choose(page, "German")
    await field(page, "German").fill("about")
    await expect(field(page, "German")).toHaveAccessibleDescription(
      `English: /about ${TEAM}`
    )
    await field(page, "German").fill("")
    await expect(progress(page)).toHaveText("Saved")
    await choose(page, "Original")
    await tab(page, "Content").click()
    await expect(field(page, "Address")).not.toHaveAttribute("aria-invalid")
    await publishPage(page)
    await expect(problems(page).getByRole("listitem")).toHaveText([
      `Address (German): ${TEAM}`,
    ])
    await problems(page).getByRole("button").click()
    await expect(tab(page, "Settings")).toHaveAttribute("aria-selected", "true")
    await expect(field(page, "German")).toBeFocused()
    await expect(field(page, "German")).toHaveAccessibleDescription(
      `English: /about ${TEAM}`
    )
    await expect(selector(page)).toHaveText("German")

    await page.keyboard.type("ueber")
    await expect(problems(page)).toBeHidden()
    await expect(field(page, "German")).toHaveValue("/ueber")
    await publishPage(page)
    await expectLive(page, "About")
    await choose(page, "Original")
    await expect(field(page, "English")).toHaveValue("/about")
    await expect(section(page, "Address")).toContainText(
      "Changes go live when you publish."
    )
  })

  test("a language is switched off and on, and keeps its address", async ({
    page,
    createLive,
    draftOf,
    visit,
  }) => {
    const id = await createLive({
      ...ABOUT,
      translations: {
        [DE]: { slug: "ueber", title: { value: "Über", original: "About" } },
      },
    })
    expect(await visit("ueber", DE)).toBe("Über")
    await openSettings(page, id)
    // The original is always on.
    await expect(
      editor(page).getByRole("switch", { name: /^Show this page/ })
    ).toHaveCount(0)
    await choose(page, "German")
    const german = languageSwitch(page, "German")
    await expect(german).toBeChecked()
    await expect(german).toHaveAccessibleDescription(
      "When it is off, visitors get “page not found” in German."
    )

    await german.click()
    await expect(german).not.toBeChecked()
    await expect(editor(page)).toContainText("This page is off in German")
    await expect(field(page, "German")).toHaveValue("/ueber")
    await expect(progress(page)).toHaveText("Saved")
    expect((await draftOf(id)).translations[DE]).toMatchObject({
      is_enabled: false,
      slug: "ueber",
    })
    // Visitors notice only with the publish.
    expect(await visit("ueber", DE)).toBe("Über")
    await publishPage(page)
    await expectLive(page, "About")
    expect(await visit("ueber", DE)).toBe(404)
    expect(await visit("about", DE)).toBe(404)
    expect(await visit("about", LV)).toBe("About")
    expect(await visit("about")).toBe("About")

    // Each language has its own, and its name switches it too.
    await choose(page, "Latvian")
    await expect(languageSwitch(page, "Latvian")).toBeChecked()
    await expect(german).toHaveCount(0)
    await selector(page).click()
    await expect(option(page, "German")).toHaveText(/Off$/)
    await option(page, "German").click()
    await editor(page).getByText("Show this page in German").click()
    await expect(german).toBeChecked()
    await expect(editor(page)).not.toContainText("This page is off in German")
    await publishPage(page)
    await expectLive(page, "About")
    expect(await visit("ueber", DE)).toBe("Über")
  })

  test("a homepage that is off in a language is said to stay the homepage", async ({
    page,
    post,
    createLive,
    visit,
  }) => {
    const id = await createLive({
      ...ABOUT,
      translations: { [DE]: { title: { value: "Über" } } },
    })
    await openSettings(page, id)
    await choose(page, "German")
    const german = languageSwitch(page, "German")
    await expect(german).toHaveAccessibleDescription(
      "When it is off, visitors get “page not found” in German."
    )

    await post("/admin/content/placements", {
      role: "homepage",
      entry_id: id,
      sales_channel_id: null,
    })
    await page.reload()
    await tab(page, "Settings").click()
    await choose(page, "German")
    await expect(german).toHaveAccessibleDescription(
      "When it is off, visitors get “page not found” at this page’s address in German. As the homepage, it still shows there, in the original."
    )
    await german.click()
    await expect(editor(page)).toContainText(
      "visitors see it there only as the homepage, in the original."
    )
    await publishPage(page)
    await expectLive(page, "About")
    expect(await visit("about", DE)).toBe(404)
    expect(await visit(null, DE)).toBe("About")
  })

  test("an address and a switch that someone else was faster with are listed", async ({
    page,
    request,
    create,
  }) => {
    const id = await create(ABOUT)
    await openSettings(page, id)
    await choose(page, "German")
    await expect(languageSwitch(page, "German")).toBeChecked()
    await answerOf(
      request.post(`${ENTRIES}/${id}`, {
        data: { revision: 1, title: "About us", slug: "about" },
        headers: await addUser(request, "Jane", "Doe"),
      })
    )
    await languageSwitch(page, "German").click()
    await field(page, "German").fill("ueber")

    await expect(changesDialog(page).getByRole("listitem")).toHaveText([
      /^Translations \(German\)\s*Switched off$/,
      /^Address \(German\)\s*\/ueber/,
    ])
  })

  test("an address in a language that the store does not have is told, without a link", async ({
    page,
    create,
    createLive,
  }) => {
    const french = { "fr-FR": { slug: "nous" } }
    await createLive({ title: "Team", slug: "team", translations: french })
    const id = await create({ ...ABOUT, translations: french })
    await openAdmin(page, `${PATH}/${id}`)
    await publishPage(page)
    await expect(problems(page).getByRole("listitem")).toHaveText([
      `Address (fr-FR): ${TEAM}. This can’t be edited here, so change it through the API.`,
    ])
    await expect(problems(page).getByRole("button")).toHaveCount(0)
  })

  test("what is the same in every language is named, and changed in the original", async ({
    page,
    post,
    createLive,
  }) => {
    await post("/admin/sales-channels", { name: "Wholesale" })
    const id = await createLive(ABOUT)
    await openSettings(page, id)
    await expect(section(page, "Sales channels")).toBeVisible()
    await choose(page, "German")
    await expect(section(page, "Sales channels")).toHaveCount(0)
    const same = section(page, "The same in every language")
    await expect(same).toContainText(
      "Sales channels: all. Hide from search engines: no. Change them in the original"
    )

    await same.getByRole("button").click()
    await expect(selector(page)).toHaveText("Original (English)")
    await expect(
      editor(page).getByRole("radio", { name: /^All sales channels/ })
    ).toBeFocused()
    await editor(page).getByRole("radio", { name: /^Only some/ }).click()
    await editor(page).getByRole("checkbox", { name: "Wholesale" }).click()
    await editor(page)
      .getByRole("switch", { name: /^Hide from search engines/ })
      .click()
    await choose(page, "German")
    await expect(same).toContainText(
      "Sales channels: Wholesale. Hide from search engines: yes."
    )
  })

  test("a new address that only a language cannot have is told while editing", async ({
    page,
    createLive,
  }) => {
    await createLive({
      title: "Team",
      slug: "team",
      translations: { [DE]: { slug: "us" } },
    })
    await openSettings(page, await createLive(ABOUT))
    await field(page, "English").fill("us")
    await expect(problems(page).getByRole("listitem")).toHaveText([
      `Address (German): ${TEAM}`,
    ])
    // Taken in all of them, it is one thing to fix, and its field says so.
    await field(page, "English").fill("team")
    await expect(field(page, "English")).toHaveAttribute("aria-invalid", "true")
    await expect(problems(page)).toHaveCount(0)
    // Until that field is out of sight.
    await tab(page, "Content").click()
    await expect(problems(page).getByRole("listitem")).toHaveText([
      `Address: ${TEAM}`,
    ])
    await problems(page).getByRole("button").click()
    await expect(field(page, "English")).toBeFocused()
    await field(page, "English").fill("us")
    await problems(page).getByRole("button").click()
    await expect(field(page, "German")).toBeFocused()
    await page.keyboard.type("ueber")
    await expect(problems(page)).toHaveCount(0)
    await publishPage(page)
    await expectLive(page, "About")
  })

  test("on a phone, a switch is large enough for a finger", async ({
    page,
    createLive,
  }) => {
    const id = await createLive(ABOUT)
    await page.setViewportSize(PHONE)
    await openSettings(page, id)
    await choose(page, "German")
    const row = editor(page)
      .locator("label")
      .filter({ hasText: "Show this page in German" })
    const change = button(page, "Change it in the original")
    for (const target of [field(page, "German"), row, change]) {
      await target.scrollIntoViewIfNeeded()
      expect(await tapHeight(target)).toBeGreaterThanOrEqual(44)
    }
    await languageSwitch(page, "German").click()
    await expect(languageSwitch(page, "German")).not.toBeChecked()
    expect(
      await editor(page).evaluate(
        ({ scrollWidth, clientWidth }) => scrollWidth > clientWidth
      )
    ).toBe(false)
  })
})

test("a store without other languages has one address and no switches", async ({
  page,
  createLive,
}) => {
  const answered = page.waitForResponse("**/admin/content/languages")
  await openSettings(page, await createLive(ABOUT))
  await answered
  await expect(field(page, "Address")).toHaveValue("/about")
  await expect(section(page, "Address").getByRole("textbox")).toHaveCount(1)
  await expect(
    editor(page).getByRole("switch", { name: /^Show this page/ })
  ).toHaveCount(0)
})
