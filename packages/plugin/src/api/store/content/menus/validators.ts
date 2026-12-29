import { z } from "@medusajs/framework/zod"
import { channelQuery } from "../../../utils/store-channels"

export const StoreGetMenu = z.object(channelQuery)
export type StoreGetMenu = z.infer<typeof StoreGetMenu>
