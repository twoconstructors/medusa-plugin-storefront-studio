import { model } from "@medusajs/framework/utils"
import { REDIRECT_ID_PREFIX } from "../redirects"

/**
 * An old address that an editor typed, and where its visitors are sent: to a target
 * or to a typed address, never both. What it leads to can be gone by now.
 */
export const StorefrontStudioRedirect = model
  .define("storefront_studio_redirect", {
    id: model.id({ prefix: REDIRECT_ID_PREFIX }).primaryKey(),
    /** In the one form that `parseAddress` gives, without what is after a `?`. */
    path: model.text(),
    /** What is after the `?`, in that form too, or `""`. */
    query: model.text().default(""),
    /** What kind of target it is: one of Medusa's records, or an entry's type. */
    reference: model.text().nullable(),
    reference_id: model.text().nullable(),
    url: model.text().nullable(),
    /** `null` for all channels, except those with a redirect of their own. */
    sales_channel_id: model.text().nullable(),
  })
  .indexes([
    { on: ["path"] },
    // Two, because a unique index does not take two `null`s for the same.
    {
      name: "IDX_storefront_studio_redirect_default_unique",
      on: ["path", "query"],
      unique: true,
      where: { sales_channel_id: null },
    },
    {
      name: "IDX_storefront_studio_redirect_channel_unique",
      on: ["path", "query", "sales_channel_id"],
      unique: true,
      where: { sales_channel_id: { $ne: null } },
    },
  ])
  .skipDeletedAtIndex()
