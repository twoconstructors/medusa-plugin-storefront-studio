import { model } from "@medusajs/framework/utils"
import { defineModel } from "../columns"
import { StorefrontStudioEntry } from "./entry"

/**
 * A category that a live post is in, which need not be live itself. It is gone with
 * either of the two entries.
 */
export const StorefrontStudioPostInCategory = defineModel(
  "storefront_studio_post_in_category",
  {
    id: model.id({ prefix: "sfpostin" }).primaryKey(),
    /** The post, as `entry_id`. */
    entry: model.belongsTo(() => StorefrontStudioEntry, {
      mappedBy: "in_categories",
    }),
    /** The entry of the category, as `category_id`. */
    category: model.belongsTo(() => StorefrontStudioEntry, {
      mappedBy: "posts",
    }),
    /** The category's place among those of the post. */
    rank: model.number(),
  }
).indexes([
  {
    // PostgreSQL cuts the generated name at 63 characters.
    name: "IDX_storefront_studio_post_in_category_unique",
    on: ["entry_id", "category_id"],
    unique: true,
  },
])
