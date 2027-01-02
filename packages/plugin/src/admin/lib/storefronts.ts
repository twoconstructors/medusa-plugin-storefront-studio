import type { DescribedRecord } from "./api/described-records"
import type { DescribedProduct } from "./api/product-descriptions"

/** A site that can show a draft, as the plugin's option names it. */
export type Storefront = {
  name: string
  /** Where its pages begin, without a slash at the end. */
  url: string
  /** `null` for one that shows all sales channels. */
  sales_channel_ids: string[] | null
  /** Where its preview page is, below `url`. */
  preview_path: string
  /** Where a page is, below `url`, with `:slug` for its address. */
  page_path: string
  /** Where a product's page is, below `url`, with `:handle` for its handle. */
  product_path: string
  /**
   * The same for an entry of any type, and for a collection and a category, by the
   * name of the type.
   */
  paths: Record<string, string> & Record<"collection" | "category", string>
}

/** Which entry is the homepage of a channel, or the default with `null`. */
type Homepage = { entry_id: string; sales_channel_id: string | null }

/** Whether it shows an entry that is in these channels, `null` for all. */
export const showsChannels = (
  { sales_channel_ids: own }: Storefront,
  ids: string[] | null
): boolean =>
  ids === null || (own === null ? ids.length > 0 : ids.some((id) => own.includes(id)))

/**
 * Which of those that show the entry the preview is on, by their place in the
 * option. The chosen one is back as soon as it shows the entry again. Without
 * one, the preview stays where it is for as long as it can.
 */
export const storefrontToShow = <T extends { index: number }>(
  shown: T[],
  { chosen, last }: { chosen?: number; last?: number }
): T | undefined =>
  shown.find(({ index }) => index === chosen) ??
  shown.find(({ index }) => index === last) ??
  shown[0]

/**
 * Whether the entry is at the storefront's own address. One with several
 * channels has the default homepage there, as the Store API answers it.
 */
export function isHomepageOf(
  { sales_channel_ids: channels }: Storefront,
  entryId: string,
  homepages: Homepage[]
): boolean {
  const homepageOf = (channelId: string | null) =>
    homepages.find(({ sales_channel_id }) => sales_channel_id === channelId)
  const homepage =
    homepageOf(channels?.length === 1 ? (channels[0] ?? null) : null) ??
    homepageOf(null)
  return homepage?.entry_id === entryId
}

/** A path of the plugin's options, with what an entry has in place of `:slug`. */
export const pathAt = (pattern: string, slug: string): string =>
  pattern.split(":slug").join(slug)

/** Where visitors find a page, or an entry of another type with an address. */
export const pageAddress = (
  { url, page_path, paths }: Storefront,
  {
    type = "page",
    slug,
    isHomepage,
  }: { type?: string; slug: string; isHomepage: boolean }
): string =>
  isHomepage
    ? url
    : url + pathAt((type === "page" ? undefined : paths[type]) ?? page_path, slug)

/** Where visitors see an entry, or why nobody can be sent there. */
export type LivePage =
  | { address: string; reason?: undefined }
  | {
      address?: undefined
      reason: "notLive" | "noStorefront" | "notShown" | "unknown"
    }

/**
 * Where a live entry is: at its live address, on the first of the storefronts
 * that shows its live channels. Its draft can have others of both already.
 */
export function livePageOf(
  entry: { id: string; type?: string; live: { slug: string } | null },
  {
    storefronts,
    channelIds,
    homepages,
  }: {
    /** In the order in which they are tried. `undefined` when not known. */
    storefronts: Storefront[] | undefined
    /** `null` for all, and `undefined` when not known. */
    channelIds: string[] | null | undefined
    homepages: Homepage[]
  }
): LivePage {
  if (!entry.live) {
    return { reason: "notLive" }
  }
  if (storefronts?.length === 0) {
    return { reason: "noStorefront" }
  }
  if (!storefronts || channelIds === undefined) {
    return { reason: "unknown" }
  }
  const storefront = storefronts.find((storefront) =>
    showsChannels(storefront, channelIds)
  )
  if (!storefront) {
    return { reason: "notShown" }
  }
  return {
    address: pageAddress(storefront, {
      type: entry.type,
      slug: entry.live.slug,
      isHomepage: isHomepageOf(storefront, entry.id, homepages),
    }),
  }
}

/** What visitors can see of a product, in the same words as of the other kinds. */
export const visibilityOfProduct = ({
  status,
  sales_channel_ids,
}: Pick<DescribedProduct, "status" | "sales_channel_ids">): Pick<
  DescribedRecord,
  "hidden" | "channels"
> => ({
  hidden: status === "published" ? undefined : "notPublished",
  channels: sales_channel_ids ?? "unknown",
})

/** Where visitors find a record of Medusa, or why nobody can be sent there. */
export type LiveRecord =
  | { address: string; reason?: undefined }
  | {
      address?: undefined
      reason:
        | NonNullable<DescribedRecord["hidden"]>
        | "noStorefront"
        | "notShown"
        | "channelsHidden"
        | "unknown"
    }

/**
 * Where a record of Medusa is, on the first storefront that shows its channels.
 * Whether an entry describes it makes no difference.
 */
export function liveRecordOf(
  record: Pick<DescribedRecord, "kind" | "handle" | "hidden" | "channels">,
  /** `undefined` when not known. */
  storefronts: Storefront[] | undefined
): LiveRecord {
  const { hidden, channels } = record
  if (hidden) {
    return { reason: hidden }
  }
  if (!storefronts) {
    return { reason: "unknown" }
  }
  if (storefronts.length === 0) {
    return { reason: "noStorefront" }
  }
  if (channels === "unknown") {
    return { reason: "channelsHidden" }
  }
  const storefront = storefronts.find((storefront) =>
    showsChannels(storefront, channels)
  )
  if (!storefront) {
    return { reason: "notShown" }
  }
  return { address: recordAddress(storefront, record) }
}

/** Where visitors find a record, once they can see it. */
export const recordAddress = (
  { url, product_path, paths }: Storefront,
  { kind, handle }: Pick<DescribedRecord, "kind" | "handle">
): string =>
  url +
  (kind === "product" ? product_path : paths[kind])
    .split(":handle")
    .join(encodeURIComponent(handle))

/**
 * Its preview page, for as long as the token is valid. Without a language, it
 * shows the original.
 */
export const previewAddress = (
  { url, preview_path }: Storefront,
  {
    locale,
    ...parameters
  }: { type: string; id: string; token: string; locale?: string | undefined }
): string =>
  `${url}${preview_path}?${new URLSearchParams({
    ...parameters,
    ...(locale !== undefined && { locale }),
  })}`
