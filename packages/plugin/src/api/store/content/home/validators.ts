import { z } from "@medusajs/framework/zod"
import { channelQuery } from "../../../utils/store-channels"

export const StoreGetHome = z.object(channelQuery)
export type StoreGetHome = z.infer<typeof StoreGetHome>
