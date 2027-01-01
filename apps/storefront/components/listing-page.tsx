import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { decodedPart } from "../lib/address"
import { getSettings } from "../lib/content"
import { getListingPage, type ListingKind } from "../lib/listings"
import { metadataOf } from "../lib/metadata"
import { movedOrMissing, type Query } from "../lib/moved"
import { ListingContent } from "./listing-content"

type Props = {
  kind: ListingKind
  /** As it is in the address. */
  handle: string
  /** The language, or `""` for the original. `null` for one that there is not. */
  locale: string | null
}

const PATHS: Record<ListingKind, string> = {
  collection: "/collections",
  category: "/categories",
}

export async function listingMetadata(props: Props): Promise<Metadata> {
  const found = await find(props)
  const settings = await getSettings(found?.locale ?? props.locale ?? "")
  return metadataOf(
    found && {
      title: found.listing.name,
      description: found.listing.description ?? "",
      image: null,
    },
    settings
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
    return props.locale === null
      ? notFound()
      : await movedOrMissing(
          `${PATHS[props.kind]}/${decodeURIComponent(props.handle)}`,
          props.locale,
          query
        )
  }
  return <ListingContent kind={props.kind} {...found} />
}

async function find({ kind, handle: encoded, locale }: Props) {
  const handle = decodedPart(encoded)
  return handle === null || locale === null
    ? null
    : await getListingPage(kind, handle, locale)
}
