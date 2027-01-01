import { model } from "@medusajs/framework/utils"
import { entryColumns } from "../columns"

/**
 * A category that a live post is in, which need not be live itself. The migration has
 * the references to both entries by hand, so that it is gone with either of them.
 */
export const StorefrontStudioPostInCategory = model
  .define("storefront_studio_post_in_category", {
    ...entryColumns("sfpostin"),
    /** The entry of the category. */
    category_id: model.text(),
    /** The category's place among those of the post. */
    rank: model.number(),
  })
  .indexes([
    {
      // PostgreSQL cuts the generated name at 63 characters.
      name: "IDX_storefront_studio_post_in_category_unique",
      on: ["entry_id", "category_id"],
      unique: true,
    },
    // For the posts of a category.
    { on: ["category_id"] },
  ])
  .skipDeletedAtIndex()
