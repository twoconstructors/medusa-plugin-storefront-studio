import { useQuery } from "@tanstack/react-query"
import { channelKeys } from "./query-keys"
import { CURRENT, inTime, readAll } from "./request"
import { sdk } from "./sdk"

export type SalesChannel = { id: string; name: string }

/** All of the store's sales channels, by name. Without `enabled`, none is loaded. */
export const useSalesChannels = ({ enabled = true } = {}) =>
  useQuery({
    // Medusa's own screens change channels without telling this query.
    ...CURRENT,
    queryKey: channelKeys.all,
    queryFn: () =>
      readAll<SalesChannel>(async (offset) => {
        const { sales_channels, count } = await inTime(
          sdk.admin.salesChannel.list({
            fields: "id,name",
            order: "name",
            limit: 200,
            offset,
          })
        )
        return { rows: sales_channels, count }
      }),
    enabled,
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
