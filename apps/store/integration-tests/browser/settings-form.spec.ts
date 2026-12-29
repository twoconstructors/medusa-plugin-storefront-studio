/** The screen "Site settings", with the settings of every sales channel. */
import type { Page } from "@playwright/test"
import {
  addUser,
  answerOf,
  changesDialog,
  ENTRIES,
  holdChanges,
  loseNextAnswer,
  prompt,
  publishSummary,
  summary,
  tapHeight,
  watchChanges,
} from "./editor"
import { picker, pickerButton, storeImage, tile } from "./images"
import {
  expect,
  openAdmin,
  PHONE,
  setLocales,
  test as base,
  titles,
} from "./test"

const PATH = "/storefront/settings"
const PLACEMENTS = "**/admin/content/placements*"
const DE = "de-DE"
/** Longer than a pause in typing that makes another change. */
const PAUSE = 1_200

const test = base.extend<{
  /** Saves settings without the browser, and gives back their id. */
  make: (fields: object, draft?: object) => Promise<string>
  /** Publishes settings that `make` has saved. */
  makeLive: (fields: object, draft?: object) => Promise<string>
  /** Gives back the settings that are stored, once all is saved. */
  stored: () => Promise<any>
  /** How many sets of settings there are. */
  countSets: () => Promise<number>
}>({
  make: async ({ post }, use) => {
    await use(async (fields, draft) => {
      const { entry } = await post(ENTRIES, { type: "settings" })
      await post(`${ENTRIES}/${entry.id}`, { revision: 1, fields, ...draft })
      return entry.id
    })
  },
  makeLive: async ({ make, post }, use) => {
    await use(async (fields, draft) => {
      const id = await make(fields, draft)
      await post(`${ENTRIES}/${id}/publish`, { revision: 2 })
      return id
    })
  },
  stored: async ({ page, sql, get }, use) => {
    await use(async () => {
      await expect(progress(page)).toHaveText("Saved")
      const [{ entry_id }] = await sql(
        `select entry_id from storefront_studio_placement
         where role = 'settings' and sales_channel_id is null`
      )
      return (await get(`${ENTRIES}/${entry_id}`)).entry
    })
  },
  countSets: async ({ sql }, use) => {
    await use(
      async () =>
        (
          await sql(
            "select id from storefront_studio_entry where type = 'settings'"
          )
        ).length
    )
  },
})

const social = (network: string, link: string) => ({ fields: { network, link } })

const form = (page: Page) => page.locator(".sfs-settings")
const group = (page: Page, name: string) =>
  form(page).getByRole("region", { name, exact: true })
/** By its label, which also says whether it can stay empty. */
const field = (page: Page, name: string) =>
  form(page).getByRole("textbox", {
    name: new RegExp(`^${name}( \\(optional\\))?$`),
  })
const button = (page: Page, name: string) =>
  form(page).getByRole("button", { name, exact: true })
const progress = (page: Page) => page.locator(".sfs-settings-progress")
const alert = (page: Page) => form(page).getByRole("alert")
const links = (page: Page) =>
  group(page, "Social links").getByRole("listitem")
const network = (page: Page, index = 0) =>
  links(page).nth(index).getByRole("combobox", { name: "Network" })
const address = (page: Page, name: string) => field(page, `${name} address`)
const addLink = (page: Page) => button(page, "Add link")
const problems = (page: Page) =>
  form(page).getByRole("region", { name: /^Fix \d+ things? to publish$/ })
const lines = (page: Page) =>
  summary(page)
    .getByRole("region", { name: /^Changes/ })
    .getByRole("listitem")
/** What a screen reader is told of an undo. */
const message = (page: Page) =>
  form(page).locator("[aria-live] > p", { hasText: /^(Un|Re)done/ })
/** The way to another section. */
const section = (page: Page, name: string) =>
  page
    .getByRole("navigation", { name: "Storefront" })
    .getByRole("link", { name })

async function expectLive(page: Page) {
  await expect(
    page.locator("[data-sonner-toast]", { hasText: "The site settings are live" })
  ).toBeVisible()
  await expect(form(page).getByText("Published", { exact: true })).toBeVisible()
}

test("looking at settings that nobody made yet stores nothing", async ({
  page,
  countSets,
}) => {
  await openAdmin(page, "/storefront/pages")
  const sent = watchChanges(page)
  await section(page, "Site settings").click()

  await expect(page).toHaveURL(`/app${PATH}`)
  await expect(page).toHaveTitle("Site settings - Medusa")
  await expect(section(page, "Site settings")).toHaveAttribute(
    "aria-current",
    "page"
  )
  await expect(form(page).getByRole("heading")).toHaveText([
    "Site settings",
    "Shop",
    "Contact",
    "Announcement",
    "Social links",
    "Search engines and sharing",
  ])
  await expect(progress(page)).toHaveText("Nothing to save yet")
  await expect(form(page).getByText("Draft", { exact: true })).toBeVisible()
  await expect(button(page, "Publish")).toBeDisabled()
  await expect(links(page)).toHaveCount(0)
  // The heading says already what it is the text of.
  await expect(
    group(page, "Announcement").getByText("Text (optional)")
  ).toBeVisible()

  // What was undone is no change either.
  await field(page, "Site name").pressSequentially("A")
  await page.keyboard.press("Backspace")
  await expect(progress(page)).toHaveText("Nothing to save yet")
  await section(page, "Pages").click()
  await expect(page).toHaveURL(/\/storefront\/pages$/)
  await expect(prompt(page)).toHaveCount(0)
  expect(sent).toEqual([])
  expect(await countSets()).toBe(0)
})

test("the first change makes the settings, which are there after a reload", async ({
  page,
  stored,
  countSets,
}) => {
  await openAdmin(page, PATH)
  const changes = await holdChanges(page)

  await field(page, "Site name").pressSequentially("Baltic")
  await expect.poll(changes.count).toBe(1)
  await expect(progress(page)).toHaveText("Saving…")
  // While they are made, and while they are saved.
  await field(page, "Site name").pressSequentially(" Li")
  await changes.letOneThrough()
  await expect.poll(changes.count).toBe(2)
  await field(page, "Site name").pressSequentially("nen")
  await changes.letOneThrough()
  await changes.letOneThrough()

  await expect(progress(page)).toHaveText("Saved")
  await expect(field(page, "Site name")).toBeFocused()
  await expect(page).toHaveURL(`/app${PATH}`)
  expect(await stored()).toMatchObject({
    type: "settings",
    status: "draft",
    draft: { title: "", slug: "", fields: { site_name: "Baltic Linen" } },
  })

  await page.reload()
  await expect(field(page, "Site name")).toHaveValue("Baltic Linen")
  await field(page, "Phone").fill("112")
  await expect.poll(changes.count).toBe(4)
  await changes.letOneThrough()
  expect((await stored()).draft.fields).toMatchObject({
    site_name: "Baltic Linen",
    phone: "112",
  })
  expect(await countSets()).toBe(1)
})

test("two tabs that begin at once make one set, and neither overwrites the other", async ({
  page,
  context,
  stored,
  countSets,
}) => {
  await openAdmin(page, PATH)
  await expect(field(page, "Site name")).toBeVisible()
  const [second, third] = [await context.newPage(), await context.newPage()]
  for (const tab of [second, third]) {
    await tab.goto(`/app${PATH}`)
    await expect(progress(tab)).toHaveText("Nothing to save yet")
  }

  // Both ask for the settings before either has saved anything.
  const [ours, theirs] = [await holdChanges(page), await holdChanges(second)]
  await field(page, "Site name").fill("Ours")
  await field(second, "Site name").fill("Theirs")
  await expect.poll(ours.count).toBe(1)
  await expect.poll(theirs.count).toBe(1)
  await ours.letOneThrough()
  await theirs.letOneThrough()
  await expect.poll(ours.count).toBe(2)
  await expect.poll(theirs.count).toBe(2)
  await ours.letOneThrough()
  await expect(progress(page)).toHaveText("Saved")
  await theirs.letOneThrough()
  await expect(changesDialog(second)).toContainText("Theirs")

  // This one asks when the others have saved already.
  await field(third, "Email").fill("third@example.com")
  await expect(changesDialog(third)).toContainText("third@example.com")

  expect(await countSets()).toBe(1)
  expect((await stored()).draft.fields).toMatchObject({
    site_name: "Ours",
    email: "",
  })
  await changesDialog(third).getByRole("button", { name: /^Load / }).click()
  await expect(field(third, "Site name")).toHaveValue("Ours")
  await expect(field(third, "Email")).toHaveValue("")
  await field(third, "Email").fill("third@example.com")
  await expect(progress(third)).toHaveText("Saved")
  expect((await stored()).draft.fields).toMatchObject({
    site_name: "Ours",
    email: "third@example.com",
  })
})

test("each kind of field is saved", async ({ page, request, stored }) => {
  const logo = await storeImage(request, "logo.png", { alt: "Baltic Linen" })
  const share = await storeImage(request, "share.png", { alt: "Our shop" })
  await openAdmin(page, PATH)

  for (const [name, text] of [
    ["Site name", "Baltic Linen"],
    ["Footer text", "Linen\nsince 1990"],
    ["Email", "hello@example.com"],
    ["Phone", "+371 20000000"],
    ["Text", "Free shipping this week"],
    ["Title", "Linen for every day"],
    ["Description", "Woven in Riga"],
  ]) {
    await field(page, name).fill(text)
  }
  for (const [label, name] of [
    ["Logo", "logo.png"],
    ["Sharing image", "share.png"],
  ]) {
    await button(page, `Add image: ${label}`).click()
    await tile(page, name).click()
    await pickerButton(page, "Use image").click()
    await expect(picker(page)).toBeHidden()
    await expect(button(page, `Replace: ${label}`)).toBeFocused()
  }
  await expect(group(page, "Shop")).toContainText("Alt text: Baltic Linen")
  await expect(group(page, "Search engines and sharing")).toContainText(
    "Shown when someone shares a link"
  )
  await addLink(page).click()
  await network(page).click()
  await page.getByRole("option", { name: "LinkedIn" }).click()
  await address(page, "LinkedIn").fill("https://linkedin.example.com/linen")

  expect((await stored()).draft).toMatchObject({
    fields: {
      site_name: "Baltic Linen",
      logo,
      footer_text: "Linen\nsince 1990",
      email: "hello@example.com",
      phone: "+371 20000000",
      announcement: "Free shipping this week",
      social_links: [
        {
          id: expect.any(String),
          fields: {
            network: "linkedin",
            link: "https://linkedin.example.com/linen",
          },
          translations: {},
        },
      ],
      seo_title: "Linen for every day",
      seo_description: "Woven in Riga",
      seo_image: share,
    },
    translations: {},
    blocks: [],
  })

  await page.reload()
  await expect(field(page, "Footer text")).toHaveValue("Linen\nsince 1990")
  await expect(network(page)).toHaveText("LinkedIn")
  await expect(address(page, "LinkedIn")).toHaveValue(
    "https://linkedin.example.com/linen"
  )
  await button(page, "Remove: Logo").click()
  await expect(button(page, "Add image: Logo")).toBeFocused()
  expect((await stored()).draft.fields.logo).toBe("")
})

test("social links are added, corrected and removed", async ({
  page,
  stored,
}) => {
  await openAdmin(page, PATH)
  const saved = async () =>
    (await stored()).draft.fields.social_links.map(({ fields }: any) => fields)

  // The keyboard goes from the network to the address and the bin.
  await addLink(page).focus()
  await page.keyboard.press("Enter")
  await expect(network(page)).toBeFocused()
  await expect(network(page)).toHaveText("Instagram")
  await page.keyboard.press("Tab")
  await expect(address(page, "Instagram")).toBeFocused()
  await page.keyboard.type("instagram.example.com/linen")
  await expect(address(page, "Instagram")).toHaveAccessibleDescription(
    /^Start the link with https/
  )
  await expect(button(page, "Publish")).toBeDisabled()
  await address(page, "Instagram").fill("https://instagram.example.com/linen")
  await expect(address(page, "Instagram")).not.toHaveAttribute("aria-invalid")
  expect(await saved()).toEqual([
    { network: "instagram", link: "https://instagram.example.com/linen" },
  ])

  // One without anything in it goes without a question.
  await addLink(page).click()
  await expect(network(page, 1)).toBeFocused()
  await links(page).nth(1).getByRole("button", { name: /^Remove/ }).click()
  await expect(prompt(page)).toHaveCount(0)
  await expect(links(page)).toHaveCount(1)
  await expect(address(page, "Instagram")).toBeFocused()

  await addLink(page).click()
  await network(page, 1).click()
  await page.getByRole("option", { name: "YouTube" }).click()
  await address(page, "YouTube").fill("https://youtube.example.com/linen")
  expect(await saved()).toEqual([
    { network: "instagram", link: "https://instagram.example.com/linen" },
    { network: "youtube", link: "https://youtube.example.com/linen" },
  ])

  await button(page, "Remove Instagram").click()
  await expect(prompt(page)).toContainText("Remove this social link?")
  // The settings are no page that it could be removed from.
  await expect(
    prompt(page).getByText(
      "Social link: Instagram is removed, with its translations.",
      { exact: true }
    )
  ).toBeVisible()
  await prompt(page).getByRole("button", { name: "Cancel" }).click()
  await expect(links(page)).toHaveCount(2)
  await expect(button(page, "Remove Instagram")).toBeFocused()
  await button(page, "Remove Instagram").click()
  await prompt(page).getByRole("button", { name: "Remove" }).click()
  await expect(links(page)).toHaveCount(1)
  await expect(address(page, "YouTube")).toBeFocused()
  expect(await saved()).toHaveLength(1)

  await button(page, "Remove YouTube").click()
  await prompt(page).getByRole("button", { name: "Remove" }).click()
  await expect(addLink(page)).toBeFocused()
  expect(await saved()).toEqual([])
})

test("changes are undone and redone with the keys", async ({
  page,
  make,
  stored,
}) => {
  await make({
    site_name: "Baltic",
    social_links: [
      social("instagram", "https://instagram.example.com/linen"),
      social("x", "https://x.example.com/linen"),
    ],
  })
  await openAdmin(page, PATH)
  const undo = () => page.keyboard.press("ControlOrMeta+z")
  const redo = () => page.keyboard.press("ControlOrMeta+Shift+z")

  await field(page, "Site name").press("End")
  await page.keyboard.type(" Linen")
  await page.waitForTimeout(PAUSE)
  await field(page, "Phone").fill("112")
  await button(page, "Remove Instagram").click()
  await prompt(page).getByRole("button", { name: "Remove" }).click()
  await expect(links(page)).toHaveCount(1)
  expect((await stored()).draft.fields.social_links).toHaveLength(1)

  await undo()
  await expect(links(page)).toHaveCount(2)
  await expect(address(page, "Instagram")).toHaveValue(
    "https://instagram.example.com/linen"
  )
  await expect(address(page, "Instagram")).toBeFocused()
  await expect(message(page)).toHaveText(
    "Undone. Social link (Instagram): Added"
  )
  await undo()
  await expect(field(page, "Phone")).toHaveValue("")
  await expect(field(page, "Phone")).toBeFocused()
  await expect(message(page)).toHaveText("Undone. Phone: Emptied")
  // Also from a place that is no field.
  await page.evaluate(() => (document.activeElement as HTMLElement).blur())
  await undo()
  await expect(field(page, "Site name")).toHaveValue("Baltic")
  await expect(field(page, "Site name")).toBeFocused()
  await undo()
  await expect(field(page, "Site name")).toHaveValue("Baltic")

  await redo()
  await expect(field(page, "Site name")).toHaveValue("Baltic Linen")
  await redo()
  await redo()
  await expect(links(page)).toHaveCount(1)
  await expect(address(page, "X")).toBeFocused()
  await undo()
  const { fields } = (await stored()).draft
  expect(fields).toMatchObject({ site_name: "Baltic Linen", phone: "112" })
  expect(fields.social_links.map(({ fields }: any) => fields.network)).toEqual([
    "instagram",
    "x",
  ])
})

test("a refused publish leads to each field that it is about", async ({
  page,
  make,
  stored,
}) => {
  await make({ phone: "112", social_links: [social("tiktok", "")] })
  await openAdmin(page, PATH)
  await button(page, "Publish").click()
  await publishSummary(page)

  await expect(problems(page)).toBeFocused()
  await expect(summary(page)).toHaveCount(0)
  await expect(problems(page).getByRole("listitem")).toHaveText([
    "Add a site name",
    "Social link (TikTok): add a link",
  ])
  await expect(field(page, "Site name")).toHaveAccessibleDescription(
    "Add a site name"
  )
  await expect(address(page, "TikTok")).toHaveAccessibleDescription(
    "Add a link"
  )
  await problems(page).getByRole("button", { name: /add a link$/ }).click()
  await expect(address(page, "TikTok")).toBeFocused()
  await page.keyboard.type("https://tiktok.example.com/linen")
  await problems(page).getByRole("button", { name: "Add a site name" }).click()
  await expect(field(page, "Site name")).toBeFocused()
  await page.keyboard.type("Baltic")
  await expect(problems(page)).toBeHidden()
  expect((await stored()).status).toBe("draft")

  await button(page, "Publish").click()
  await publishSummary(page)
  await expectLive(page)
  expect((await stored()).status).toBe("published")
})

test("a publish shows what changes, and then visitors have it", async ({
  page,
  request,
  sql,
  stored,
}) => {
  const [{ token }] = await sql(
    "select token from api_key where type = 'publishable' order by created_at limit 1"
  )
  const visit = async () => {
    const { entry } = await answerOf(
      request.get("/store/content/settings", {
        headers: { "x-publishable-api-key": token },
      })
    )
    return entry.fields
  }
  await openAdmin(page, PATH)
  await field(page, "Site name").fill("Baltic")
  await field(page, "Email").fill("hello@example.com")
  // Long before the pause that starts a save.
  await button(page, "Publish").click()

  await expect(summary(page)).toHaveAccessibleName("Publish the site settings")
  await expect(lines(page)).toHaveText([
    /^These settings go live\s*Your storefront shows them on every page$/,
  ])
  await expect(summary(page)).toContainText(
    "Goes live at once in every sales channel that doesn’t have settings of its own."
  )
  expect((await stored()).status).toBe("draft")
  await publishSummary(page)
  await expectLive(page)
  await expect(button(page, "Publish")).toBeFocused()
  await expect(button(page, "Publish")).toBeDisabled()
  expect(await visit()).toMatchObject({ site_name: "Baltic" })

  await field(page, "Site name").fill("Baltic Linen")
  await field(page, "Title").fill("Linen for every day")
  await field(page, "Text").fill("Free shipping")
  await addLink(page).click()
  await address(page, "Instagram").fill("https://instagram.example.com/linen")
  await expect(
    form(page).getByText("Unpublished changes", { exact: true })
  ).toBeVisible()
  await button(page, "Publish").click()
  await expect(lines(page)).toHaveText([
    /^Site name\s*Changed$/,
    /^Announcement\s*Changed$/,
    /^Social links\s*Changed$/,
    /^Search engines and sharing, Title\s*Changed$/,
  ])
  await expect(summary(page)).toContainText(
    "The version that is live now stays in History."
  )
  expect(await visit()).toMatchObject({ site_name: "Baltic" })
  await page.keyboard.press("Escape")
  await expect(button(page, "Publish")).toBeFocused()
  await button(page, "Publish").click()
  await publishSummary(page)
  await expect(form(page).getByText("Published", { exact: true })).toBeVisible()
  expect(await visit()).toMatchObject({
    site_name: "Baltic Linen",
    announcement: "Free shipping",
  })
})

test("someone else's save is named, and what is not saved can be copied", async ({
  page,
  request,
  make,
  stored,
}) => {
  const id = await make({ site_name: "Baltic", phone: "112" })
  await openAdmin(page, PATH)
  await expect(field(page, "Site name")).toHaveValue("Baltic")
  await answerOf(
    request.post(`${ENTRIES}/${id}`, {
      data: { revision: 2, fields: { site_name: "Theirs" } },
      headers: await addUser(request, "Jane", "Doe"),
    })
  )

  await field(page, "Site name").fill("Mine")

  await expect(changesDialog(page)).toHaveAccessibleName(
    "Jane Doe saved the site settings while you were editing"
  )
  await expect(changesDialog(page).getByRole("listitem")).toHaveText([
    /^Site name.*Mine/,
  ])
  await page.keyboard.press("Escape")
  await expect(alert(page)).toContainText(
    "Someone else saved the site settings first."
  )
  await expect(progress(page)).toHaveText("Not saved")
  await button(page, "Show unsaved changes").click()
  await changesDialog(page)
    .getByRole("button", { name: "Load Jane Doe’s version" })
    .click()
  await expect(field(page, "Site name")).toHaveValue("Theirs")
  await expect(alert(page)).toBeHidden()

  await field(page, "Phone").fill("113")
  expect((await stored()).draft).toMatchObject({
    revision: 4,
    fields: { site_name: "Theirs", phone: "113" },
  })
})

test("a lost connection saves nothing twice, and leaving asks", async ({
  page,
  context,
  stored,
  countSets,
}) => {
  await openAdmin(page, PATH)
  await expect(field(page, "Site name")).toBeVisible()
  await context.setOffline(true)
  await field(page, "Site name").fill("Baltic")
  await expect(progress(page)).toHaveText("Not saved")
  await expect(alert(page)).toContainText("Saving is tried again by itself.")

  await section(page, "Pages").click()
  await expect(prompt(page)).toContainText("Leave without saving?")
  await prompt(page).getByRole("button", { name: "Keep editing" }).click()
  await expect(page).toHaveURL(`/app${PATH}`)
  await expect(field(page, "Site name")).toHaveValue("Baltic")

  await context.setOffline(false)
  await expect(progress(page)).toHaveText("Saved")
  await expect(alert(page)).toBeHidden()

  // While it asks, it saves too, and then there is nothing to ask.
  await context.setOffline(true)
  await field(page, "Site name").fill("Baltic Linen")
  await section(page, "Pages").click()
  await expect(prompt(page)).toContainText("Leave without saving?")
  await context.setOffline(false)
  await expect(page).toHaveURL(/\/storefront\/pages$/)
  await section(page, "Site settings").click()
  await expect(field(page, "Site name")).toHaveValue("Baltic Linen")

  // Whoever leaves anyway loses only what was not saved.
  await context.setOffline(true)
  await field(page, "Site name").fill("Lost")
  await section(page, "Media").click()
  await prompt(page)
    .getByRole("button", { name: "Leave without saving" })
    .click()
  await expect(page).toHaveURL(/\/storefront\/media$/)
  await context.setOffline(false)
  await section(page, "Site settings").click()
  await expect(field(page, "Site name")).toHaveValue("Baltic Linen")
  expect((await stored()).draft.fields.site_name).toBe("Baltic Linen")
  expect(await countSets()).toBe(1)
})

test("a first change whose answer is lost is simply sent again", async ({
  page,
  stored,
  countSets,
}) => {
  await openAdmin(page, PATH)
  await loseNextAnswer(page)

  await field(page, "Site name").fill("Baltic")

  await expect(progress(page)).toHaveText("Saved")
  await expect(field(page, "Site name")).toHaveValue("Baltic")
  expect((await stored()).draft).toMatchObject({
    revision: 2,
    fields: { site_name: "Baltic" },
  })
  expect(await countSets()).toBe(1)
})

test("settings that fail to load can be loaded again", async ({
  page,
  make,
}) => {
  await make({ site_name: "Baltic" })
  await page.route(PLACEMENTS, (route) =>
    route.fulfill({ status: 500, json: {} })
  )
  await openAdmin(page, PATH)

  const failure = page.getByRole("alert")
  await expect(failure).toContainText("The site settings could not be loaded")
  await expect(failure).toContainText("Check your connection and try again.")
  // An empty form would look as if there were no settings yet.
  await expect(field(page, "Site name")).toHaveCount(0)
  await page.unroute(PLACEMENTS)
  await page.getByRole("button", { name: "Try again" }).click()
  await expect(field(page, "Site name")).toHaveValue("Baltic")
  await expect(failure).toBeHidden()
})

test("all of it works with the keyboard", async ({ page, stored }) => {
  await openAdmin(page, PATH)
  await field(page, "Site name").focus()
  await page.keyboard.type("Baltic")
  for (const next of [
    button(page, "Add image: Logo"),
    field(page, "Footer text"),
    field(page, "Email"),
    field(page, "Phone"),
    field(page, "Text"),
    addLink(page),
  ]) {
    await page.keyboard.press("Tab")
    await expect(next).toBeFocused()
  }

  await page.keyboard.press("Space")
  await expect(network(page)).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(page.getByRole("option", { name: "Instagram" })).toBeFocused()
  await page.keyboard.type("Pin")
  await expect(page.getByRole("option", { name: "Pinterest" })).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(network(page)).toHaveText("Pinterest")
  await expect(network(page)).toBeFocused()
  await page.keyboard.press("Tab")
  await page.keyboard.type("https://pinterest.example.com/linen")
  await page.keyboard.press("Tab")
  await expect(button(page, "Remove Pinterest")).toBeFocused()

  await button(page, "Publish").focus()
  await page.keyboard.press("Enter")
  await expect(summary(page)).toBeFocused()
  // The key that opened it does not publish as well.
  await page.keyboard.press("Enter")
  await expect(summary(page)).toBeVisible()
  await summary(page)
    .getByRole("button", { name: "Publish", exact: true })
    .focus()
  await page.keyboard.press("Enter")
  await expectLive(page)
  expect((await stored()).status).toBe("published")
})

test("an image names the settings that use it, and leads there", async ({
  page,
  request,
  make,
}) => {
  const logo = await storeImage(request, "logo.png")
  await make({ site_name: "Baltic", logo })
  await openAdmin(page, `/storefront/media/${logo}`)

  const drawer = page.getByRole("dialog", { name: "logo.png" })
  await expect(drawer).toContainText("Used in")
  await drawer.getByRole("link", { name: "Site settings" }).click()

  await expect(page).toHaveURL(`/app${PATH}`)
  await expect(group(page, "Shop")).toContainText("logo.png")
})

test("the settings are no page in the list of pages", async ({
  page,
  post,
  makeLive,
}) => {
  await makeLive({ site_name: "Baltic" })
  await post(ENTRIES, { type: "page", title: "About" })
  await openAdmin(page, "/storefront/pages")
  await expect(titles(page)).toHaveText(["About"])
})

test.describe("in a store with languages", () => {
  test.beforeEach(({ get, post }) => setLocales(get, post, DE))
  test.afterEach(({ get, post }) => setLocales(get, post))

  test("a text that was changed in Medusa is settled before the next publish", async ({
    page,
    get,
    post,
    sql,
    makeLive,
    stored,
  }) => {
    const id = await makeLive(
      { site_name: "Shop" },
      { translations: { [DE]: { fields: { site_name: { value: "Laden" } } } } }
    )
    const [row] = await sql(
      "select id from storefront_studio_settings where entry_id = $1",
      [id]
    )
    const { translations } = await get(
      `/admin/translations?reference_id=${row.id}&locale_code=${DE}`
    )
    await post("/admin/translations/batch", {
      update: [{ id: translations[0].id, translations: { site_name: "Markt" } }],
    })
    await openAdmin(page, PATH)

    const edits = form(page).getByRole("group", { name: /Site name/ })
    await expect(edits).toContainText("Laden")
    await expect(edits).toContainText("Markt")
    await button(page, "Keep the draft: Site name (German)").click()
    await expect(edits).toHaveCount(0)
    expect(
      (await stored()).draft.translations[DE].fields.site_name
    ).toMatchObject({ value: "Laden", replaces: "Markt" })
    await button(page, "Publish").click()
    await publishSummary(page)
    await expectLive(page)
  })
})

test.describe("on a phone", () => {
  test.use({ hasTouch: true, viewport: PHONE })

  test("it fits, and a finger can hit all of it", async ({ page, make }) => {
    await make({
      site_name: `Baltic${"x".repeat(80)}`,
      social_links: [
        social("instagram", `https://instagram.example.com/${"y".repeat(80)}`),
      ],
    })
    await openAdmin(page, PATH)
    await expect(field(page, "Site name")).toBeVisible()
    await expect(
      page.getByRole("button", { name: "Storefront section: Site settings" })
    ).toBeVisible()

    const tooWide = await form(page).evaluate((element) =>
      [element, ...element.querySelectorAll("*")]
        .filter((one) => {
          const { right, width } = one.getBoundingClientRect()
          return width > 0 && right > window.innerWidth
        })
        .map(({ outerHTML }) => outerHTML.slice(0, 200))
    )
    expect(tooWide).toEqual([])
    const label = (await group(page, "Contact").getByText("Email (optional)").boundingBox())!
    const title = (await group(page, "Contact")
      .getByRole("heading")
      .boundingBox())!
    // Below what the group is for, and not beside it.
    expect(label.y).toBeGreaterThan(title.y + title.height)
    expect(label.x).toBe(title.x)
    for (const target of [
      button(page, "Publish"),
      field(page, "Site name"),
      button(page, "Add image: Logo"),
      network(page),
      address(page, "Instagram"),
      button(page, "Remove Instagram"),
      addLink(page),
    ]) {
      expect(await tapHeight(target)).toBeGreaterThanOrEqual(44)
    }

    await addLink(page).tap()
    await expect(network(page, 1)).toBeFocused()
    await field(page, "Phone").fill("112")
    await expect(progress(page)).toHaveText("Saved")
    await button(page, "Publish").tap()
    await expect(summary(page)).toBeVisible()
    await publishSummary(page)
    // The new link has no address yet.
    await expect(problems(page)).toBeInViewport()
    await problems(page).getByRole("button").first().tap()
    await expect(address(page, "Instagram").last()).toBeFocused()
    await expect(address(page, "Instagram").last()).toBeInViewport()
  })
})
