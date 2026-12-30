import { z } from "@medusajs/framework/zod"
import { parseTarget } from "../../../../definitions"
import { oneOrSeveral } from "../../../utils/filter-query"

export const AdminDescribeLinks = z.object({
  /** As a draft has them. */
  link: oneOrSeveral(
    z.string().refine((link) => parseTarget(link) !== undefined),
    "A link names a target, as page:, product:, collection: or category: and its id."
  ),
})
export type AdminDescribeLinks = z.infer<typeof AdminDescribeLinks>
