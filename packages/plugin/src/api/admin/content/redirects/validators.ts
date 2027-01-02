import { z } from "@medusajs/framework/zod"
import { isStorableText } from "../../../../definitions/storable-text"
import { redirectOrders } from "../../../../modules/storefront-studio/domain/redirects"
import { oneOrSeveral, searchText } from "../../../utils/filter-query"
import {
  fitsInPage,
  pageOrIdsQuery,
  TOO_MANY,
} from "../../../utils/page-query"

export const AdminListRedirects = z
  .object({
    /** Looked for in the old address and in the typed one. */
    q: searchText.optional(),
    sales_channel_id: oneOrSeveral(
      searchText,
      "This id cannot be searched for."
    ).optional(),
    /** Such as `product`, or `address` for those that lead to a typed address. */
    reference: oneOrSeveral(
      searchText,
      "This kind cannot be searched for."
    ).optional(),
    order: z.enum(redirectOrders).default("-created_at"),
    ...pageOrIdsQuery,
  })
  .refine(fitsInPage, TOO_MANY)
export type AdminListRedirects = z.infer<typeof AdminListRedirects>

/** An address that someone is about to redirect, or does already. */
export const AdminCheckAddress = z.object({
  path: z.string(),
  sales_channel_id: searchText.optional(),
})
export type AdminCheckAddress = z.infer<typeof AdminCheckAddress>

const id = z.string().refine(isStorableText, "This is not an id.")

/** The workflow checks what the texts say, and answers with all problems at once. */
export const AdminCreateRedirect = z.object({
  path: z.string(),
  url: z.string().nullish(),
  reference: z.string().nullish(),
  reference_id: z.string().nullish(),
  /** An empty one is a mistake, and not all channels. */
  sales_channel_id: id.min(1).nullish(),
})
export type AdminCreateRedirect = z.infer<typeof AdminCreateRedirect>

export const AdminUpdateRedirect = AdminCreateRedirect.partial()
export type AdminUpdateRedirect = z.infer<typeof AdminUpdateRedirect>
