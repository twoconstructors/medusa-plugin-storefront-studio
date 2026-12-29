import { z } from "@medusajs/framework/zod"
import { channelQuery } from "../../../utils/store-channels"

export const StoreGetSettings = z.object(channelQuery)
export type StoreGetSettings = z.infer<typeof StoreGetSettings>
