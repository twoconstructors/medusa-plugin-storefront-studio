import {
  RichText,
  type CategoryEntry,
  type CollectionEntry,
} from "medusa-storefront-studio-react"
import type { PreviewListing } from "../lib/content"
import { linksIn } from "../lib/languages"
import {
  listingVersions,
  type Listing,
  type ListingKind,
} from "../lib/listings"
import { getProductsIn } from "../lib/products"
import { Blocks } from "./blocks"
import { ProductCards } from "./product-cards"
import { SiteFrame } from "./site-frame"

type Props = {
  kind: ListingKind
  /** `null` in the preview of a category that visitors cannot see yet. */
  listing: Listing | null
  /** `null` when nobody has published content for it. */
  entry: CollectionEntry | CategoryEntry | PreviewListing | null
  /** The language of both, or `""` for the original. */
  locale: string
  isPreview?: boolean
}

/**
 * The page of a collection or a category: its text and blocks above its products.
 * The same for a live one and a preview, so that they never differ. Only a form
 * cannot be sent in a preview.
 */
export async function ListingContent({
  kind,
  listing,
  entry,
  locale,
  isPreview = false,
}: Props) {
  const linkTo = await linksIn(locale)
  const products = listing ? await getProductsIn(kind, listing.id, locale) : []
  const description = entry?.fields.description
  return (
    <SiteFrame
      locale={locale}
      languages={
        listing
          ? { versions: await listingVersions(kind, listing, locale), locale }
          : undefined
      }
    >
      <main>
        {listing && <h1>{listing.name}</h1>}
        {description ? (
          <RichText content={description} linkTo={linkTo} />
        ) : (
          listing?.description && (
            <p className="plain-description">{listing.description}</p>
          )
        )}
        {entry && (
          <Blocks entry={entry} locale={locale} isPreview={isPreview} />
        )}
        {products.length > 0 && (
          <ProductCards products={products} linkTo={linkTo} />
        )}
      </main>
    </SiteFrame>
  )
}
