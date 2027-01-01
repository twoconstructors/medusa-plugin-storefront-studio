import type {
  CategoryEntry,
  CategoryFields,
  CollectionEntry,
  CollectionFields,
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
import type { PreviewCategory, PreviewPost } from "./blog"
import type { PreviewShop } from "./shops"

export type Page = Entry<PageFields>
export type PreviewPage = PreviewEntry<PageFields> & { type: "page" }
/** The description of a product. */
export type PreviewProduct = PreviewEntry<ProductFields> & {
  type: "product"
  product_id: string
}

/** The content of a collection or a category. */
export type PreviewListing =
  | (PreviewEntry<CollectionFields> & {
      type: "collection"
      collection_id: string
    })
  | (PreviewEntry<CategoryFields> & { type: "category"; category_id: string })

/** What can be previewed, which its `type` tells apart. */
export type Preview =
  | PreviewPage
  | PreviewProduct
  | PreviewListing
  | PreviewPost
  | PreviewCategory
  | PreviewShop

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

/** `is_typed` tells that an editor typed `url`, so that it is meant as it is. */
export type Redirect = Link & { is_typed: boolean }

/**
 * Where a visitor goes on who opened this address, with what is after the `?`: to
 * what an editor chose, or to where the entry is now that had the address before.
 * `null` when there is none. Only for an address at which there is nothing.
 */
export async function getRedirect(
  path: string,
  locale: string
): Promise<Redirect | null> {
  const query = new URLSearchParams({ path, ...(locale && { locale }) })
  const answer = await getLive<{ redirect: Redirect }>(`redirects?${query}`)
  return answer && answer.redirect
}

/**
 * The rich description of a product, or `null` to show Medusa's plain one. Its
 * `locale` is the language that it is in, which can be the original for one that
 * was asked for. Never throws: a product can be bought without it.
 */
export const getDescription = (productId: string, locale: string) =>
  getContentOf<ProductEntry>("products", productId, locale)

/**
 * The same for the text and the blocks of a collection or a category, whose page
 * is worth showing without them too.
 */
export const getListingContent = (
  kind: "collection" | "category",
  id: string,
  locale: string
): Promise<CollectionEntry | CategoryEntry | null> =>
  kind === "collection"
    ? getContentOf<CollectionEntry>("collections", id, locale)
    : getContentOf<CategoryEntry>("categories", id, locale)

async function getContentOf<Found>(
  route: "products" | "collections" | "categories",
  id: string,
  locale: string
): Promise<Found | null> {
  try {
    return await getEntry(
      `${route}/${encodeURIComponent(id)}${localeQuery(locale)}`
    )
  } catch (error) {
    console.error(`The content in ${route} could not be loaded`, error)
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
): Promise<Preview | PreviewProblem> {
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
