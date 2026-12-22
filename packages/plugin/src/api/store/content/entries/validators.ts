import { z } from "@medusajs/framework/zod"
import { pageQuery } from "../../../utils/page-query"

export const StoreListEntries = z.object(pageQuery)
export type StoreListEntries = z.infer<typeof StoreListEntries>
