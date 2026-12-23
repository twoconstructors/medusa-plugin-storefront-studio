import { model } from "@medusajs/framework/utils"
import { entryColumns } from "../columns"

/** Which entry a sales channel uses in a role, such as its homepage. */
export const StorefrontStudioPlacement = model
  .define("storefront_studio_placement", {
    ...entryColumns("sfplace"),
    role: model.text(),
    /** `null` for the default: every channel without a placement of its own. */
    sales_channel_id: model.text().nullable(),
  })
  .indexes([
    // Two, because a unique index does not take two `null`s for the same.
    { on: ["role"], unique: true, where: { sales_channel_id: null } },
    {
      on: ["role", "sales_channel_id"],
      unique: true,
      where: { sales_channel_id: { $ne: null } },
    },
  ])
  .skipDeletedAtIndex()
