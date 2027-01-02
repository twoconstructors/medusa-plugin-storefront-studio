import { z } from "@medusajs/framework/zod"
import { entryMarks } from "../../../../modules/storefront-studio/domain/entries"
import { oneOrSeveral, searchText } from "../../../utils/filter-query"
import { pageQuery } from "../../../utils/page-query"

/** Of a product's description. `none` is for a product without one. */
export const descriptionStatuses = [...entryMarks, "none"] as const
export type DescriptionStatus = (typeof descriptionStatuses)[number]

/** `-` is for descending. */
const productOrders = ["title", "-title", "created_at", "-created_at"] as const

export const AdminListProducts = z.object({
  /** Looked for where Medusa's own list of products does. */
  q: searchText.optional(),
  id: oneOrSeveral(searchText, "This id cannot be searched for.").optional(),
  status: oneOrSeveral(
    z.enum(descriptionStatuses),
    `A status is one of: ${descriptionStatuses.join(", ")}.`
  ).optional(),
  order: z.enum(productOrders).default("-created_at"),
  ...pageQuery,
})
export type AdminListProducts = z.infer<typeof AdminListProducts>
