/** What the tests of the screen "Site settings" share. */
import type { Page } from "@playwright/test"
import { answerOf, ENTRIES, summary } from "./editor"
import { expect, test as base } from "./test"

export const PATH = "/storefront/settings"

/** The one that every test starts with. The storefront's key is for it. */
export const FIRST_CHANNEL = "Default Sales Channel"

export const test = base.extend<{
  /** Adds a sales channel in Medusa, and gives back its id. */
  makeChannel: (name: string) => Promise<string>
  /** Saves settings of one sales channel, and gives back their id. */
  makeOwn: (channelId: string, fields: object) => Promise<string>
  /** Publishes them too. */
  makeOwnLive: (channelId: string, fields: object) => Promise<string>
  /** Saves settings without the browser, and gives back their id. */
  make: (fields: object, draft?: object) => Promise<string>
  /** Publishes settings that `make` has saved. */
  makeLive: (fields: object, draft?: object) => Promise<string>
  /** Gives back the settings that are stored, once all is saved. */
  stored: () => Promise<any>
  /** How many sets of settings there are. */
  countSets: () => Promise<number>
  /** What visitors get, in a language or without one. */
  visit: (locale?: string) => Promise<any>
}>({
  makeChannel: async ({ post }, use) => {
    await use(
      async (name) =>
        (await post("/admin/sales-channels", { name })).sales_channel.id
    )
  },
  makeOwn: async ({ post }, use) => {
    await use(async (sales_channel_id, fields) => {
      const { entry } = await post(ENTRIES, {
        type: "settings",
        sales_channel_id,
      })
      await post(`${ENTRIES}/${entry.id}`, { revision: 1, fields })
      return entry.id
    })
  },
  makeOwnLive: async ({ makeOwn, post }, use) => {
    await use(async (channelId, fields) => {
      const id = await makeOwn(channelId, fields)
      await post(`${ENTRIES}/${id}/publish`, { revision: 2 })
      return id
    })
  },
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
  visit: async ({ request, sql }, use) => {
    const [{ token }] = await sql(
      "select token from api_key where type = 'publishable' order by created_at limit 1"
    )
    await use(async (locale) => {
      const { entry } = await answerOf(
        request.get("/store/content/settings", {
          headers: { "x-publishable-api-key": token },
          params: locale === undefined ? {} : { locale },
        })
      )
      return entry
    })
  },
})

export const social = (network: string, link: string, more: object = {}) => ({
  fields: { network, link },
  ...more,
})

export const form = (page: Page) => page.locator(".sfs-settings")
export const group = (page: Page, name: string) =>
  form(page).getByRole("region", { name, exact: true })
/** By its label, which also says whether it can stay empty. */
export const field = (page: Page, name: string) =>
  form(page).getByRole("textbox", {
    name: new RegExp(`^${name}( \\(optional\\))?$`),
  })
export const button = (page: Page, name: string) =>
  form(page).getByRole("button", { name, exact: true })
export const progress = (page: Page) => page.locator(".sfs-settings-progress")
export const alert = (page: Page) => form(page).getByRole("alert")
export const links = (page: Page) =>
  group(page, "Social links").getByRole("listitem")
export const network = (page: Page, index = 0) =>
  links(page).nth(index).getByRole("combobox", { name: "Network" })
export const address = (page: Page, name: string) =>
  field(page, `${name} address`)
export const addLink = (page: Page) => button(page, "Add link")
export const problems = (page: Page) =>
  form(page).getByRole("region", { name: /^Fix \d+ things? to publish$/ })
export const lines = (page: Page) =>
  summary(page)
    .getByRole("region", { name: /^Changes/ })
    .getByRole("listitem")
/** What a screen reader is told of an undo. */
export const message = (page: Page) =>
  form(page).locator("[aria-live] > p", { hasText: /^(Un|Re)done/ })

/** Says whose settings are open, and chooses others. */
export const choice = (page: Page) =>
  form(page).getByRole("combobox", { name: "Settings for" })
export async function chooseSet(page: Page, name: string) {
  await choice(page).click()
  await page.getByRole("option", { name, exact: true }).click()
}
/** Which sales channels use the settings that are open. */
export const usage = (page: Page) => page.locator(".sfs-settings-usage")
export const addButton = (page: Page) => button(page, "Add for a channel")
export const addDrawer = (page: Page) =>
  page.getByRole("dialog", { name: "Add settings for a channel" })
export const channelField = (page: Page) =>
  addDrawer(page).getByRole("combobox", { name: "Sales channel" })
/** Chooses the sales channel in the drawer that is open. */
export async function chooseChannel(page: Page, name: string) {
  await channelField(page).click()
  await page.getByRole("option", { name, exact: true }).click()
}
export const createButton = (page: Page) =>
  addDrawer(page).getByRole("button", { name: "Create" })
export const setMenu = (page: Page) => button(page, "More for these settings")
export const toast = (page: Page, text: string) =>
  page.locator("[data-sonner-toast]", { hasText: text }).first()
/** The address of the settings of one sales channel. */
export const OWN_SET = /\/app\/storefront\/settings\/sfentry_\w+$/

export async function expectLive(
  page: Page,
  text = "The site settings are live"
) {
  await expect(toast(page, text)).toBeVisible()
  await expect(form(page).getByText("Published", { exact: true })).toBeVisible()
}

/** What reaches beyond the edge of the window, which nothing does on a phone. */
export const tooWide = (page: Page, selector: string) =>
  page.locator(selector).evaluate((element) =>
    [element, ...element.querySelectorAll("*")]
      .filter((one) => {
        const { right, width } = one.getBoundingClientRect()
        return width > 0 && right > window.innerWidth
      })
      .map(({ outerHTML }) => outerHTML.slice(0, 200))
  )
