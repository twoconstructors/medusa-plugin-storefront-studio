import { cache } from "react"
import { getListingContent } from "./content"
import { medusa } from "./medusa"
import { inOneLanguage } from "./one-language"
import { versionsAt } from "./versions"

/** What has a page that lists its products. */
export type ListingKind = "collection" | "category"

/** A collection or a category of Medusa. */
export type Listing = {
  id: string
  name: string
  handle: string
  /** Medusa's own, which is plain text. A collection has none. */
  description: string | null
}

/** What is before the handle in the address of its page. */
export const LISTING_PATHS: Record<ListingKind, string> = {
  collection: "/collections",
  category: "/categories",
}

/** Its page in each language of the store. */
export const listingVersions = (
  kind: ListingKind,
  { handle }: Listing,
  locale: string
) =>
  versionsAt(`${LISTING_PATHS[kind]}/${encodeURIComponent(handle)}`, locale)

/*
 * A `locale` below is one that the store has, or `""` for the original.
 */

/**
 * What the page of a collection or a category shows above its products, all of it
 * in one language. `null` when visitors cannot see it. Asked once for each request.
 */
export const getListingPage = cache(
  async (kind: ListingKind, handle: string, locale: string) => {
    const found = await inOneLanguage(
      (language) => findListing(kind, { handle }, language),
      ({ id }, language) => getListingContent(kind, id, language),
      locale
    )
    return found && { ...found, listing: found.record }
  }
)

/**
 * The one of a preview. `null` for a category that visitors cannot see yet. Never
 * throws, so that the page stays connected to the editor.
 */
export async function getPreviewListing(
  kind: ListingKind,
  id: string,
  locale: string
): Promise<Listing | null> {
  try {
    return await findListing(kind, { id }, locale)
  } catch (error) {
    console.error(`The ${kind} of a preview could not be loaded`, error)
    return null
  }
}

/** Medusa leaves out a category that is not active or is internal. */
async function findListing(
  kind: ListingKind,
  filter: { handle: string } | { id: string },
  locale: string
): Promise<Listing | null> {
  const query = { ...filter, limit: 1, ...(locale && { locale }) }
  if (kind === "collection") {
    const {
      collections: [found],
    } = await medusa().store.collection.list({
      ...query,
      fields: "id,title,handle",
    })
    return found ? { ...found, name: found.title, description: null } : null
  }
  const { product_categories } = await medusa().store.category.list({
    ...query,
    fields: "id,name,handle,description",
  })
  return product_categories[0] ?? null
}
