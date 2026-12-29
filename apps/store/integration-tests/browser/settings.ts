/** What the tests of the screen "Site settings" share. */
import type { Page } from "@playwright/test"
import { answerOf, ENTRIES, summary } from "./editor"
import { expect, test as base } from "./test"

export const PATH = "/storefront/settings"

export const test = base.extend<{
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

export async function expectLive(page: Page) {
  await expect(
    page
      .locator("[data-sonner-toast]", { hasText: "The site settings are live" })
      .first()
  ).toBeVisible()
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
