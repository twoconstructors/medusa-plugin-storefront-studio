import type { MedusaStoreRequest } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { z } from "@medusajs/framework/zod"

/** The channel that a storefront asks for, the same on every store route. */
export const channelQuery = { sales_channel_id: z.string().optional() }

/**
 * The sales channels that an answer is for: the one that the request names, or
 * else all of the publishable key's. Refuses what Medusa's product routes do.
 */
export function channelsOf(
  req: MedusaStoreRequest,
  { sales_channel_id }: { sales_channel_id?: string }
): string[] {
  const { sales_channel_ids } = req.publishable_key_context
  if (sales_channel_ids.length === 0) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "The publishable key has no sales channel."
    )
  }
  if (sales_channel_id === undefined) {
    return sales_channel_ids
  }
  if (!sales_channel_ids.includes(sales_channel_id)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "The sales channel in `sales_channel_id` is not one of the publishable key's."
    )
  }
  return [sales_channel_id]
}
