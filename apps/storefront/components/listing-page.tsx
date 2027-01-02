import type { Metadata } from "next"
import { decodedPart } from "../lib/address"
import { getSettings } from "../lib/content"
import {
  getListingPage,
  LISTING_PATHS,
  listingVersions,
  type ListingKind,
} from "../lib/listings"
import { metadataOf } from "../lib/metadata"
import { movedOrMissing, type Query } from "../lib/moved"
import { alternatesOf } from "../lib/versions"
import { ListingContent } from "./listing-content"

type Props = {
  kind: ListingKind
  /** As it is in the address. */
  handle: string
  /** The language, or `""` for the original. */
  locale: string
}

export async function listingMetadata(props: Props): Promise<Metadata> {
  const found = await find(props)
  const settings = await getSettings(found?.locale ?? props.locale)
  if (!found) {
    return metadataOf(null, settings)
  }
  const { listing, locale } = found
  return metadataOf(
    { title: listing.name, description: listing.description ?? "", image: null },
    settings,
    alternatesOf(await listingVersions(props.kind, listing, locale), locale)
  )
}

export async function ListingPage({
  query,
  ...props
}: Props & {
  /** What is after the `?` of the address. */
  query: Query
}) {
  const found = await find(props)
  if (!found) {
    return await movedOrMissing(
      `${LISTING_PATHS[props.kind]}/${decodeURIComponent(props.handle)}`,
      props.locale,
      query
    )
  }
  return <ListingContent kind={props.kind} {...found} />
}

async function find({ kind, handle: encoded, locale }: Props) {
  const handle = decodedPart(encoded)
  return handle === null ? null : await getListingPage(kind, handle, locale)
}
