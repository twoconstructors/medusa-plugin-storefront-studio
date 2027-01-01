import { z } from "@medusajs/framework/zod"
import { channelQuery } from "../../../utils/store-channels"

export const StoreGetRedirect = z.object(channelQuery)
export type StoreGetRedirect = z.infer<typeof StoreGetRedirect>
