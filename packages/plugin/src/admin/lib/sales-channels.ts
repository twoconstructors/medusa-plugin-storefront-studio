import { useQuery } from "@tanstack/react-query"
import { QUERY_KEY } from "./entries"
import { sdk } from "./sdk"
import { isRefusal } from "./use-error-text"

export type SalesChannel = { id: string; name: string }

/** Follows in the key of the query. */
export const SALES_CHANNELS = "sales-channels"

/** All of the store's sales channels, by name. Without `enabled`, none is loaded. */
export const useSalesChannels = ({ enabled = true } = {}) =>
  useQuery({
    queryKey: [QUERY_KEY, SALES_CHANNELS],
    queryFn: async () => {
      const channels: SalesChannel[] = []
      for (;;) {
        const { sales_channels, count } = await sdk.admin.salesChannel.list({
          fields: "id,name",
          order: "name",
          limit: 200,
          offset: channels.length,
        })
        channels.push(...sales_channels)
        if (sales_channels.length === 0 || channels.length >= count) {
          return channels
        }
      }
    },
    enabled,
    // Medusa's own screens change channels without telling this query, and the
    // dashboard would keep an answer for 90 seconds.
    staleTime: 0,
    // A role that may not see them gets the same answer again.
    retry: (count, error) => !isRefusal(error) && count < 3,
  })

/**
 * Whether a channel was deleted in Medusa. One that was made a moment ago can be
 * missing in what was loaded before, so nothing is said until that is loaded again.
 */
export const isChannelGone = (
  { data, isFetching }: Pick<
    ReturnType<typeof useSalesChannels>,
    "data" | "isFetching"
  >,
  channelId: string
): boolean =>
  data !== undefined && !isFetching && !data.some(({ id }) => id === channelId)
