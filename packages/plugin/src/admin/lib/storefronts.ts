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
  /** The same for an entry of any type, by the type's name. */
  paths?: Record<string, string>
  /** Where a product's page is, below `url`, with `:handle` for its handle. */
  product_path: string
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
    (channels?.length === 1 ? homepageOf(channels[0]) : undefined) ??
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
    : url + pathAt((type === "page" ? undefined : paths?.[type]) ?? page_path, slug)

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

/** Where visitors find a product, or why nobody can be sent there. */
export type LiveProduct =
  | { address: string; reason?: undefined }
  | {
      address?: undefined
      reason:
        | "notPublished"
        | "noStorefront"
        | "notShown"
        | "channelsHidden"
        | "unknown"
    }

/**
 * Where a product of Medusa is, on the first storefront that shows its channels.
 * Whether it has a rich description makes no difference.
 */
export function liveProductOf(
  product: {
    handle: string
    status: string
    /** `null` when the user may not see them, and never for all of them. */
    sales_channel_ids: string[] | null
  },
  /** `undefined` when not known. */
  storefronts: Storefront[] | undefined
): LiveProduct {
  if (product.status !== "published") {
    return { reason: "notPublished" }
  }
  if (!storefronts) {
    return { reason: "unknown" }
  }
  if (storefronts.length === 0) {
    return { reason: "noStorefront" }
  }
  const channelIds = product.sales_channel_ids
  if (channelIds === null) {
    return { reason: "channelsHidden" }
  }
  const storefront = storefronts.find((storefront) =>
    showsChannels(storefront, channelIds)
  )
  if (!storefront) {
    return { reason: "notShown" }
  }
  return { address: productAddress(storefront, product.handle) }
}

/** Where visitors find a product, once they can see it. */
export const productAddress = (
  { url, product_path }: Storefront,
  handle: string
): string =>
  url + product_path.split(":handle").join(encodeURIComponent(handle))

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
