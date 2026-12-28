import { z } from "@medusajs/framework/zod"
import { channelQuery } from "../../../utils/store-channels"

export const StoreGetProductEntry = z.object(channelQuery)
export type StoreGetProductEntry = z.infer<typeof StoreGetProductEntry>
