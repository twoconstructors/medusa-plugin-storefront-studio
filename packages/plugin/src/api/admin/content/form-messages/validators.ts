import { z } from "@medusajs/framework/zod"
import { formMessageOrders } from "../../../../modules/storefront-studio/domain/form-messages"
import { dateFilter, oneOrSeveral, searchText } from "../../../utils/filter-query"
import {
  fitsInPage,
  pageOrIdsQuery,
  TOO_MANY,
} from "../../../utils/page-query"

const ids = oneOrSeveral(searchText, "This id cannot be searched for.")

export const AdminListFormMessages = z
  .object({
    /** Looked for in the name, the address, the message and the page's title. */
    q: searchText.optional(),
    entry_id: ids.optional(),
    sales_channel_id: ids.optional(),
    created_at: dateFilter.optional(),
    order: z.enum(formMessageOrders).default("-created_at"),
    ...pageOrIdsQuery,
  })
  .refine(fitsInPage, TOO_MANY)
export type AdminListFormMessages = z.infer<typeof AdminListFormMessages>
