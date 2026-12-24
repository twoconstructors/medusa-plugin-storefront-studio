import { z } from "@medusajs/framework/zod"
import { channelQuery } from "../../../utils/store-channels"

export const StoreGetPreview = z.object(channelQuery)
export type StoreGetPreview = z.infer<typeof StoreGetPreview>
