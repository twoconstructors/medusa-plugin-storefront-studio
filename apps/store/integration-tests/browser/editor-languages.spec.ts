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
const SAME = "Same address as in English"

const publish = (page: Page) => button(page, "Publish")
const problems = (page: Page) =>
  editor(page).getByRole("region", { name: /^Fix \d+ things? to publish$/ })
const section = (page: Page, name: string) =>
  editor(page).getByRole("region", { name, exact: true })
const languageSwitch = (page: Page, name: string) =>
  section(page, "Translations").getByRole("switch", { name, exact: true })
const selector = (page: Page) =>
  editor(page).getByRole("combobox", { name: "Language" })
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
    await expect(addresses).toHaveCount(3)
    await expect(field(page, "English")).toHaveValue("/about")
    await expect(german).toHaveValue("")
    await expect(german).toHaveAttribute("placeholder", "/about")
    await expect(german).toHaveAccessibleDescription(SAME)

    // Team has it in German, and the next one only in Latvian.
    await german.fill("/wir")
    await expect(german).toHaveAccessibleDescription(TEAM)
    await expect(german).toHaveAttribute("aria-invalid", "true")
    await expect(field(page, "Latvian")).not.toHaveAttribute("aria-invalid")
    await german.fill("mes")
    await expect(german).toHaveValue("/mes")
    await expect(progress(page)).toHaveText("Saved")
    await expect(german).toHaveAccessibleDescription("")
    expect((await draftOf(id)).translations[DE].slug).toBe("mes")

    // Not saved, and the language says so in the list.
    await german.fill("über uns")
    await expect(german).toHaveAccessibleDescription(/^Use only lower-case/)
    await expect(progress(page)).toHaveText("Not everything is saved")
    await selector(page).click()
    await expect(page.getByRole("option", { name: /^German/ })).toHaveText(
      /Not saved$/
    )
    await page.keyboard.press("Escape")
    await german.fill("mes")

    await publish(page).click()
    await expectLive(page, "About")
    expect(await visit("mes", DE)).toBe("About")
    expect(await visit("about", DE)).toBe(404)
    expect(await visit("mes", LV)).toBe("Team")
    expect(await visit("about", LV)).toBe("About")

    await german.fill("")
    await expect(german).toHaveAccessibleDescription(SAME)
    // The placeholder is what an empty one means.
    await field(page, "English").fill("us")
    await expect(german).toHaveAttribute("placeholder", "/us")
    await publish(page).click()
    await expectLive(page, "About")
    expect(await visit("us", DE)).toBe("About")
    expect(await visit("mes", DE)).toBe(404)
  })

  test("a page that was never published has only the other addresses in Settings", async ({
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
    await expect(section(page, "Address")).toContainText(
      "Until the first publish, the address in English is under Content"
    )
    await expect(section(page, "Address").getByRole("textbox")).toHaveCount(2)

    // Free in the original, so only German needs another one.
    await field(page, "German").fill("about")
    await expect(field(page, "German")).toHaveAccessibleDescription(TEAM)
    await field(page, "German").fill("")
    await tab(page, "Content").click()
    await expect(field(page, "Address")).not.toHaveAttribute("aria-invalid")
    await publish(page).click()
    await expect(problems(page).getByRole("listitem")).toHaveText([
      `Address (German): ${TEAM}`,
    ])
    await problems(page).getByRole("button").click()
    await expect(tab(page, "Settings")).toHaveAttribute("aria-selected", "true")
    await expect(field(page, "German")).toBeFocused()
    await expect(field(page, "German")).toHaveAccessibleDescription(TEAM)
    // It is there in every language, so the form stays in the original.
    await expect(selector(page)).toHaveText("Original (English)")

    await page.keyboard.type("ueber")
    await expect(problems(page)).toBeHidden()
    await expect(field(page, "German")).toHaveValue("/ueber")
    await publish(page).click()
    await expectLive(page, "About")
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
    const german = languageSwitch(page, "German")
    await expect(german).toBeChecked()
    await expect(german).toHaveAccessibleDescription("Translated")
    await expect(languageSwitch(page, "Latvian")).toHaveAccessibleDescription(
      "1 missing"
    )

    await german.click()
    await expect(german).not.toBeChecked()
    await expect(german).toHaveAccessibleDescription("Off")
    await expect(field(page, "German")).toHaveValue("/ueber")
    await expect(progress(page)).toHaveText("Saved")
    expect((await draftOf(id)).translations[DE]).toMatchObject({
      is_enabled: false,
      slug: "ueber",
    })
    // Visitors notice only with the publish.
    expect(await visit("ueber", DE)).toBe("Über")
    await publish(page).click()
    await expectLive(page, "About")
    expect(await visit("ueber", DE)).toBe(404)
    expect(await visit("about", DE)).toBe(404)
    expect(await visit("about", LV)).toBe("About")
    expect(await visit("about")).toBe("About")

    // The same settings are there while a language is chosen.
    await selector(page).click()
    await page.getByRole("option", { name: /^German\s*Off$/ }).click()
    await expect(editor(page)).toContainText("This page is off in German")
    await expect(field(page, "English")).toHaveValue("/about")
    await section(page, "Translations").getByText("German").click()
    await expect(german).toBeChecked()
    await expect(editor(page)).not.toContainText("This page is off in German")
    await publish(page).click()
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
    const languages = section(page, "Translations")
    await expect(languages).toContainText(
      "A language that is off gets “page not found”."
    )
    await expect(languages).not.toContainText("homepage")

    await post("/admin/content/placements", {
      role: "homepage",
      entry_id: id,
      sales_channel_id: null,
    })
    await page.reload()
    await tab(page, "Settings").click()
    await expect(languages).toContainText(
      "“page not found” at this page’s address. As the homepage, it still shows there, in the original."
    )
    await languageSwitch(page, "German").click()
    await selector(page).click()
    await page.getByRole("option", { name: /^German\s*Off$/ }).click()
    await expect(editor(page)).toContainText(
      "visitors see it there only as the homepage, in the original."
    )
    await publish(page).click()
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
    await publish(page).click()
    await expect(problems(page).getByRole("listitem")).toHaveText([
      `Address (fr-FR): ${TEAM}. This can’t be edited here, so change it through the API.`,
    ])
    await expect(problems(page).getByRole("button")).toHaveCount(0)
  })

  test("on a phone, a switch is large enough for a finger", async ({
    page,
    createLive,
  }) => {
    const id = await createLive(ABOUT)
    await page.setViewportSize(PHONE)
    await openSettings(page, id)
    const row = section(page, "Translations")
      .locator("label")
      .filter({ hasText: "German" })
    for (const target of [field(page, "German"), row]) {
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
  await expect(section(page, "Translations")).toHaveCount(0)
})
