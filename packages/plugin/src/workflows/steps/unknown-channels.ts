import type { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import type { ContentError, DraftContent } from "../../definitions"

/** An error for each sales channel that does not exist in Medusa. */
export async function unknownChannels(
  container: MedusaContainer,
  ids: DraftContent["sales_channel_ids"]
): Promise<ContentError[]> {
  if (!ids || ids.length === 0) {
    return []
  }
  const channels = await container
    .resolve(Modules.SALES_CHANNEL)
    .listSalesChannels({ id: ids }, { select: ["id"], take: ids.length })
  const known = new Set(channels.map(({ id }) => id))
  return ids
    .filter((id) => !known.has(id))
    .map((id) => ({
      path: "sales_channel_ids",
      code: "unknown_channel",
      message: `There is no sales channel with the id "${id}".`,
    }))
}
