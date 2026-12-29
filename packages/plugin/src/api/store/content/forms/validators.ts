import { z } from "@medusajs/framework/zod"
import { channelQuery } from "../../../utils/store-channels"

export const StoreSubmitFormParams = z.object(channelQuery)
export type StoreSubmitFormParams = z.infer<typeof StoreSubmitFormParams>
