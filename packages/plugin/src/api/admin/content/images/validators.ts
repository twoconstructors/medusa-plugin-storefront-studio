import { z } from "@medusajs/framework/zod"
import { imageTypes } from "../../../../images/formats"
import { imageOrders } from "../../../../modules/storefront-studio/domain/images"
import { dateFilter, oneOrSeveral, searchText } from "../../../utils/filter-query"
import { pageQuery } from "../../../utils/page-query"

export const AdminListImages = z.object({
  /** Looked for in the name. */
  q: searchText.optional(),
  type: oneOrSeveral(
    z.enum(imageTypes),
    `A type is one of: ${imageTypes.join(", ")}.`
  ).optional(),
  /** Whether a draft names it, or an entry that is live. */
  is_used: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .optional(),
  created_at: dateFilter.optional(),
  order: z.enum(imageOrders).default("-created_at"),
  ...pageQuery,
})
export type AdminListImages = z.infer<typeof AdminListImages>

/** Only what is sent is changed. The workflow checks the texts and languages. */
export const AdminSaveImage = z.object({
  name: z.string().optional(),
  alt: z.string().optional(),
  /** By language code. An empty text removes the translation. */
  translations: z.record(z.string(), z.string()).optional(),
})
export type AdminSaveImage = z.infer<typeof AdminSaveImage>
