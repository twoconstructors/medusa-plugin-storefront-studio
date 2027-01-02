import {
  createContentClient,
  type CategoryEntry,
  type CategoryFields,
  type CollectionEntry,
  type CollectionFields,
  type Entry,
  type Menu,
  type PageFields,
  type PreviewEntry,
  type ProductEntry,
  type ProductFields,
  type SettingsEntry,
} from "medusa-storefront-studio-react"
import { cache } from "react"
import { cachedClient, medusa } from "./medusa"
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

/** Loads what is live, from the cache. */
export const content = createContentClient(cachedClient())

/*
 * A `locale` below is one that the store has, or `""` for the original.
 */

/** `null` when there is none. Asked once for each request and language. */
export const getHomepage = cache((locale: string) =>
  content.getHomepage({ locale })
)

export const getPage = cache((slug: string, locale: string) =>
  content.getEntry<PageFields>("page", slug, { locale })
)

/**
 * The rich description of a product, or `null` to show Medusa's plain one. Its
 * `locale` is the language that it is in, which can be the original for one that
 * was asked for. Never throws: a product can be bought without it.
 */
export const getDescription = (
  productId: string,
  locale: string
): Promise<ProductEntry | null> =>
  orNull(
    "The description of a product",
    content.getProductContent(productId, { locale })
  )

/**
 * The same for the text and the blocks of a collection or a category, whose page
 * is worth showing without them too.
 */
export const getListingContent = (
  kind: "collection" | "category",
  id: string,
  locale: string
): Promise<CollectionEntry | CategoryEntry | null> =>
  orNull<CollectionEntry | CategoryEntry>(
    `The content of a ${kind}`,
    kind === "collection"
      ? content.getCollectionContent(id, { locale })
      : content.getCategoryContent(id, { locale })
  )

/**
 * What every page shares, or `null` to show a page without it. In the original
 * when the settings are not in the language. Never throws: a page is worth
 * showing without them. Asked once for each request and language.
 */
export const getSettings = cache(
  (locale: string): Promise<SettingsEntry | null> =>
    orNull("The site settings", content.getSettings({ locale }))
)

/**
 * The menu for a place, or `null` to show none: it is not there for a place that
 * nobody has made one for. Never throws, as the settings.
 */
export const getMenu = cache(
  (place: "header" | "footer", locale: string): Promise<Menu | null> =>
    orNull(`The menu for the ${place}`, content.getMenu(place, { locale }))
)

async function orNull<Found>(
  what: string,
  asked: Promise<Found | null>
): Promise<Found | null> {
  try {
    return await asked
  } catch (error) {
    console.error(`${what} could not be loaded`, error)
    return null
  }
}

/** Never cached, and never throws, so that the preview page stays connected to the editor. */
export async function getPreview(
  id: string,
  token: string,
  locale: string
): Promise<Preview | PreviewProblem> {
  try {
    return await createContentClient(medusa().client).getPreview<Preview>(
      id,
      token,
      { locale }
    )
  } catch (error) {
    console.error("The preview could not be loaded", error)
    return "failed"
  }
}
