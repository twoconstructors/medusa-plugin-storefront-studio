import { z } from "@medusajs/framework/zod"
import { pageQuery } from "../../../utils/page-query"
import { channelQuery } from "../../../utils/store-channels"

export const StoreGetEntry = z.object(channelQuery)
export type StoreGetEntry = z.infer<typeof StoreGetEntry>

export const StoreListEntries = z.object({
  ...pageQuery,
  ...channelQuery,
  /** Only for posts: the address of a category, in the language of the answer. */
  category: z.string().optional(),
})
export type StoreListEntries = z.infer<typeof StoreListEntries>
