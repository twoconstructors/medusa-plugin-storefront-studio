import { cache } from "react"
import { getListingContent } from "./content"
import { getJson } from "./medusa"
import { inOneLanguage } from "./one-language"

/** What has a page that lists its products. */
export type ListingKind = "collection" | "category"

/** A collection or a category of Medusa. */
export type Listing = {
  id: string
  name: string
  /** Medusa's own, which is plain text. A collection has none. */
  description: string | null
}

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
  const query = new URLSearchParams({
    ...filter,
    limit: "1",
    fields: kind === "collection" ? "id,title" : "id,name,description",
    ...(locale && { locale }),
  })
  if (kind === "collection") {
    const { collections } = await getJson(`collections?${query}`)
    const [found] = collections
    return found
      ? { id: found.id, name: found.title, description: null }
      : null
  }
  const { product_categories } = await getJson(`product-categories?${query}`)
  return product_categories[0] ?? null
}
