import { z } from "@medusajs/framework/zod"
import { channelQuery } from "../../../utils/store-channels"

export const StoreFindRedirect = z.object({
  /** The address that the visitor opened, with what is after the `?`. */
  path: z.string(),
  ...channelQuery,
})
export type StoreFindRedirect = z.infer<typeof StoreFindRedirect>

export const StoreGetRedirect = z.object(channelQuery)
export type StoreGetRedirect = z.infer<typeof StoreGetRedirect>
