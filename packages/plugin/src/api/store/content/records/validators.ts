import { z } from "@medusajs/framework/zod"
import { channelQuery } from "../../../utils/store-channels"

export const StoreGetRecordEntry = z.object(channelQuery)
export type StoreGetRecordEntry = z.infer<typeof StoreGetRecordEntry>
