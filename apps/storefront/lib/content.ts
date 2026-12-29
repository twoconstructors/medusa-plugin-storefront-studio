import type {
  Entry,
  PageFields,
  PreviewEntry,
  ProductEntry,
  ProductFields,
  SettingsEntry,
} from "medusa-storefront-studio-react"
import { cache } from "react"
import { getFromStore } from "./medusa"

export type Page = Entry<PageFields>
export type PreviewPage = PreviewEntry<PageFields> & { type: "page" }
/** The description of a product. */
export type PreviewProduct = PreviewEntry<ProductFields> & {
  type: "product"
  product_id: string
}

/** Why there is nothing to preview. */
export type PreviewProblem = "refused" | "missing" | "failed"

/** `null` when there is none. Asked once for each request. */
export const getHomepage = cache(() => getLive<Page>("home"))

export const getPage = cache((slug: string) =>
  getLive<Page>(`entries/page/${encodeURIComponent(slug)}`)
)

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
    return await getLive(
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
      return await getLive(`settings${localeQuery(locale)}`)
    } catch (error) {
      console.error("The site settings could not be loaded", error)
      return null
    }
  }
)

async function getLive<Found>(path: string): Promise<Found | null> {
  const answer = await get(path)
  if (answer.status === 404) {
    return null
  }
  if (!answer.ok) {
    throw new Error(`Medusa answered ${answer.status} for ${path}`)
  }
  return (await answer.json()).entry
}

/**
 * What a header can hold without a change. Any other token is not one of the
 * server's, and `fetch` would repeat it in its error, which is logged.
 */
const SENDABLE = /^[\x21-\x7e]*$/

/** Never throws, so that the preview page stays connected to the editor. */
export async function getPreview(
  id: string,
  token: string,
  locale: string
): Promise<PreviewPage | PreviewProduct | PreviewProblem> {
  if (!SENDABLE.test(token)) {
    return "refused"
  }
  const path = `preview/${encodeURIComponent(id)}${localeQuery(locale)}`
  try {
    const answer = await get(path, {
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

const localeQuery = (locale: string) =>
  locale && `?${new URLSearchParams({ locale })}`

const get = (path: string,headers?: Record<string, string>) =>
  getFromStore(`content/${path}`, headers)
