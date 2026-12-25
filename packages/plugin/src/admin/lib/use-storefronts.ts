import { useQuery } from "@tanstack/react-query"
import { useState } from "react"
import { QUERY_KEY, type Entry } from "./entries"
import { listHomepagePlacements } from "./homepages"
import { sdk } from "./sdk"
import { isHomepageOf, showsChannels, type Storefront } from "./storefronts"

const useStorefronts = () =>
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

/** The storefronts that show the entry as it is stored, and the chosen one. */
export function useShownStorefronts(entry: Entry | undefined) {
  const query = useStorefronts()
  const [chosen, setChosen] = useState(0)
  const shown = (query.data ?? [])
    // Two can have the same name.
    .map((storefront, index) => ({ ...storefront, index }))
    .filter(
      (storefront) =>
        entry && showsChannels(storefront, entry.draft.sales_channel_ids)
    )
  return {
    query,
    shown,
    // The chosen one is back as soon as it shows the entry again.
    current: shown.find(({ index }) => index === chosen) ?? shown[0],
    choose: setChosen,
  }
}

export type ShownStorefronts = ReturnType<typeof useShownStorefronts>

/** Whether the entry is at the storefront's own address, and not at its slug. */
export function useIsHomepageOf(
  storefront: Storefront,
  { id, placements }: Entry
): boolean {
  const isAny = placements.length > 0
  const { data } = useQuery({
    queryKey: [QUERY_KEY, "homepage-placements"],
    queryFn: listHomepagePlacements,
    // A channel can have another homepage than the default, which this can be.
    enabled: isAny,
    staleTime: 0,
  })
  return isAny && data !== undefined && isHomepageOf(storefront, id, data)
}
