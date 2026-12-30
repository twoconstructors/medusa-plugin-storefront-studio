/** What the tests of the menus in the admin share. */
import type { Page } from "@playwright/test"
import { ENTRIES } from "./editor"
import { test as base } from "./products"
import { setLocales } from "./test"

export const PATH = "/storefront/menus"
export const DE = "de-DE"
/** The channel that a new store of Medusa has. */
export const FIRST_CHANNEL = "Default Sales Channel"

type MenuInput = {
  role?: string
  sales_channel_id?: string
  items?: object[]
  isLive?: boolean
}

export const test = base.extend<{
  /** Adds a sales channel, and gives back its id. */
  makeChannel: (name: string) => Promise<string>
  /** Makes a menu without the browser, and gives back its id. */
  makeMenu: (title: string, input?: MenuInput) => Promise<string>
  /** The menus that are stored, by title. */
  storedMenus: () => Promise<any[]>
  setLanguages: (...codes: string[]) => Promise<void>
}>({
  makeChannel: async ({ post }, use) => {
    await use(
      async (name) =>
        (await post("/admin/sales-channels", { name })).sales_channel.id
    )
  },
  makeMenu: async ({ post }, use) => {
    await use(async (title, { items = [], isLive = false, ...where } = {}) => {
      const { entry } = await post(ENTRIES, {
        type: "menu",
        title,
        role: "header",
        ...where,
      })
      const path = `${ENTRIES}/${entry.id}`
      await post(path, { revision: 1, title, fields: { items } })
      if (isLive) {
        await post(`${path}/publish`, { revision: 2 })
      }
      return entry.id
    })
  },
  storedMenus: async ({ get }, use) => {
    await use(
      async () => (await get(`${ENTRIES}?type=menu&order=title`)).entries
    )
  },
  setLanguages: async ({ get, post }, use) => {
    await use((...codes) => setLocales(get, post, ...codes))
    await setLocales(get, post)
  },
})

/** An item of a menu, as a save sends it. */
export const item = (
  label: string,
  link = "",
  depth = 0,
  german?: string
) => ({
  fields: { label, link, depth },
  ...(german !== undefined && {
    translations: { [DE]: { label: { value: german } } },
  }),
})

export const toast = (page: Page, text: string) =>
  page.getByText(text, { exact: true })
