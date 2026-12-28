import { useQuery } from "@tanstack/react-query"
import { useEffect, useRef, useState } from "react"
import { QUERY_KEY, type Entry, type ListedEntry } from "./entries"
import { findLiveChannels, listHomepagePlacements } from "./homepages"
import type { DescribedProduct } from "./product-descriptions"
import { sdk } from "./sdk"
import {
  isHomepageOf,
  livePageOf,
  liveProductOf,
  showsChannels,
  storefrontToShow,
  type LivePage,
  type LiveProduct,
  type Storefront,
} from "./storefronts"

export const useStorefronts = () =>
  useQuery({
    queryKey: [QUERY_KEY, "storefronts"],
    queryFn: async () => {
      const { storefronts } = await sdk.client.fetch<{
        storefronts: Storefront[]
      }>("/admin/content/storefronts")
      return storefronts
    },
    // Without a connection, an error now and not a wait until there is one.
    networkMode: "always",
  })

/**
 * The storefronts that show what is in these sales channels, or in all with `null`,
 * and the one that the preview is on. There is none while the channels are not known.
 */
export function useShownStorefronts(channelIds: string[] | null | undefined) {
  const query = useStorefronts()
  const [chosen, setChosen] = useState<number>()
  const last = useRef<number>(undefined)
  const shown = (query.data ?? [])
    // Two can have the same name.
    .map((storefront, index) => ({ ...storefront, index }))
    .filter(
      (storefront) =>
        channelIds !== undefined && showsChannels(storefront, channelIds)
    )
  const current = storefrontToShow(shown, { chosen, last: last.current })
  useEffect(() => {
    if (current) {
      last.current = current.index
    }
  })
  return { query, shown, current, choose: setChosen }
}

export type ShownStorefronts = ReturnType<typeof useShownStorefronts>

/** Whether the entry is at the storefront's own address, and not at its slug. */
export function useIsHomepageOf(storefront: Storefront, entry: Entry): boolean {
  return isHomepageOf(storefront, entry.id, useHomepagesFor(entry))
}

/**
 * All homepages when the entry is one of them, and else none. Also none until
 * they are loaded: a homepage has an address of its own, which works too.
 */
function useHomepagesFor({ placements }: Pick<ListedEntry, "placements">) {
  const isAny = placements.length > 0
  const { data } = useQuery({
    queryKey: [QUERY_KEY, "homepage-placements"],
    queryFn: listHomepagePlacements,
    // A channel can have another homepage than the default, which this can be.
    enabled: isAny,
    staleTime: 0,
  })
  return isAny && data ? data : []
}

/**
 * Where visitors see the entry: on `preferred` when that shows it, and else on
 * the first storefront in the option that does.
 */
export function useLivePage(
  entry: ListedEntry,
  preferred?: Storefront
): LivePage {
  const { data: storefronts } = useStorefronts()
  // A draft with changes can have other channels than the live version. It only
  // matters when a storefront does not show all of them.
  const isAsked =
    entry.status === "changed" &&
    storefronts !== undefined &&
    storefronts.some(({ sales_channel_ids }) => sales_channel_ids !== null)
  const { data: asked } = useQuery({
    queryKey: [QUERY_KEY, "live-channels", entry.id],
    queryFn: () => findLiveChannels(entry.id),
    enabled: isAsked,
    // Never what was live before.
    staleTime: 0,
    gcTime: 0,
    networkMode: "always",
  })
  const homepages = useHomepagesFor(entry)
  const known = entry.status === "changed" ? null : entry.draft.sales_channel_ids

  return livePageOf(entry, {
    storefronts: inOrder(storefronts, preferred),
    channelIds: isAsked ? asked : known,
    homepages,
  })
}

/** The same of a product, which has its description on its own page. */
export function useLiveProduct(
  /** Missing when it is not known. */
  product: DescribedProduct | undefined,
  preferred?: Storefront
): LiveProduct {
  const { data: storefronts } = useStorefronts()
  return product
    ? liveProductOf(product, inOrder(storefronts, preferred))
    : { reason: "unknown" }
}

const inOrder = (
  storefronts: Storefront[] | undefined,
  preferred: Storefront | undefined
) => (storefronts && preferred ? [preferred, ...storefronts] : storefronts)
