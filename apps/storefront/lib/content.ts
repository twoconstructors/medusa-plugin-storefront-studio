import type {
  Entry,
  Link,
  Menu,
  PageFields,
  PreviewEntry,
  ProductEntry,
  ProductFields,
  SettingsEntry,
} from "medusa-storefront-studio-react"
import { cache } from "react"
import { getCachedFromStore, getFromStore } from "./medusa"
import type { PreviewShop } from "./shops"

export type Page = Entry<PageFields>
export type PreviewPage = PreviewEntry<PageFields> & { type: "page" }
/** The description of a product. */
export type PreviewProduct = PreviewEntry<ProductFields> & {
  type: "product"
  product_id: string
}

/** Why there is nothing to preview. */
export type PreviewProblem = "refused" | "missing" | "failed"

/*
 * A `locale` below is one that the store has, or `""` for the original.
 */

/** `null` when there is none. Asked once for each request and language. */
export const getHomepage = cache((locale: string) =>
  getEntry<Page>(`home${localeQuery(locale)}`)
)

export const getPage = cache((slug: string, locale: string) =>
  getEntry<Page>(
    `entries/page/${encodeURIComponent(slug)}${localeQuery(locale)}`
  )
)

/**
 * Where the page is now that had this address before, without the language before
 * it. `null` when there is none. Only for an address without a page.
 */
export async function getRedirect(
  slug: string,
  locale: string
): Promise<string | null> {
  const answer = await getLive<{ redirect: Link }>(
    `redirects/page/${encodeURIComponent(slug)}${localeQuery(locale)}`
  )
  return answer && answer.redirect.url
}

/**
 * The rich description of a product, or `null` to show Medusa's plain one. Its
 * `locale` is the language that it is in, which can be the original for one that
 * was asked for. Never throws: a product can be bought without it.
 */
export async function getDescription(
  productId: string,
  locale: string
): Promise<ProductEntry | null> {
  try {
    return await getEntry(
      `products/${encodeURIComponent(productId)}${localeQuery(locale)}`
    )
  } catch (error) {
    console.error("The description of a product could not be loaded", error)
    return null
  }
}

/**
 * What every page shares, or `null` to show a page without it. In the original
 * when the settings are not in the language. Never throws: a page is worth
 * showing without them. Asked once for each request and language.
 */
export const getSettings = cache(
  async (locale: string): Promise<SettingsEntry | null> => {
    try {
      return await getEntry(`settings${localeQuery(locale)}`)
    } catch (error) {
      console.error("The site settings could not be loaded", error)
      return null
    }
  }
)

/**
 * The menu for a place, or `null` to show none: it is not there for a place that
 * nobody has made one for. Never throws, as the settings.
 */
export const getMenu = cache(
  async (place: "header" | "footer", locale: string): Promise<Menu | null> => {
    try {
      const answer = await getLive<{ menu: Menu }>(
        `menus/${place}${localeQuery(locale)}`
      )
      return answer && answer.menu
    } catch (error) {
      console.error("A menu could not be loaded", error)
      return null
    }
  }
)

/** One entry that is live, or `null` when there is none. */
export async function getEntry<Found>(path: string): Promise<Found | null> {
  const answer = await getLive<{ entry: Found }>(path)
  return answer && answer.entry
}

/** What the Store API answers, or `null` for a 404. */
export async function getLive<Answer>(path: string): Promise<Answer | null> {
  const answer = await getCachedFromStore(`content/${path}`)
  if (answer.status === 404) {
    return null
  }
  if (!answer.ok) {
    throw new Error(`Medusa answered ${answer.status} for ${path}`)
  }
  return await answer.json()
}

/**
 * What a header can hold without a change. Any other token is not one of the
 * server's, and `fetch` would repeat it in its error, which is logged.
 */
const SENDABLE = /^[\x21-\x7e]*$/

/** Never cached, and never throws, so that the preview page stays connected to the editor. */
export async function getPreview(
  id: string,
  token: string,
  locale: string
): Promise<PreviewPage | PreviewProduct | PreviewShop | PreviewProblem> {
  if (!SENDABLE.test(token)) {
    return "refused"
  }
  const path = `content/preview/${encodeURIComponent(id)}${localeQuery(locale)}`
  try {
    const answer = await getFromStore(path, {
      "x-storefront-studio-preview-token": token,
    })
    if (answer.ok) {
      return (await answer.json()).entry
    }
    if (answer.status === 401) {
      return "refused"
    }
    if (answer.status === 404) {
      return "missing"
    }
    console.error(`Medusa answered ${answer.status} for a preview`)
  } catch (error) {
    console.error("The preview could not be loaded", error)
  }
  return "failed"
}

export const localeQuery = (locale: string) =>
  locale && `?${new URLSearchParams({ locale })}`
