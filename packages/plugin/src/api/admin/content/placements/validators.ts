import { z } from "@medusajs/framework/zod"
import { isStorableText } from "../../../../definitions/storable-text"
import { pageQuery } from "../../../utils/page-query"

export const AdminListPlacements = z.object(pageQuery)
export type AdminListPlacements = z.infer<typeof AdminListPlacements>

export const AdminSetPlacement = z.object({
  role: z.string(),
  /** `null` for the default. It has to be sent, so that none is left out. */
  sales_channel_id: z
    .string()
    .refine(isStorableText, "This is not the id of a sales channel.")
    .nullable(),
  entry_id: z.string(),
})
export type AdminSetPlacement = z.infer<typeof AdminSetPlacement>
