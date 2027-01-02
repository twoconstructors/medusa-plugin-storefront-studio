import { z } from "@medusajs/framework/zod"
import { isStorableText } from "../../definitions/storable-text"
import { MAX_BATCH } from "./page-query"

/** What a route that ends with `/batch` takes, in the form of Medusa's own. */
export const AdminBatchDelete = z.object({
  delete: z
    .array(z.string().refine(isStorableText, "This is not an id."))
    .min(1)
    .max(MAX_BATCH),
})
export type AdminBatchDelete = z.infer<typeof AdminBatchDelete>

/**
 * So many ids take about 400 KB, and Medusa's own limit is 100 KB. Medusa reads the
 * body before it checks the login, so this limit is open to anyone.
 */
export const batchBodyParser = { sizeLimit: 1024 * 1024 }
