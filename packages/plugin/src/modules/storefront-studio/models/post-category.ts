import { model } from "@medusajs/framework/utils"
import { entryColumns } from "../columns"

/** The published fields of a category of posts. A post has the ids of its own. */
export const StorefrontStudioPostCategory = model
  .define("storefront_studio_post_category", {
    ...entryColumns("sfpostcat"),
    description: model.text().translatable().default(""),
    seo_title: model.text().translatable().default(""),
    seo_description: model.text().translatable().default(""),
    seo_image: model.text().translatable().default(""),
    hide_from_search: model.boolean().default(false),
  })
  .indexes([{ on: ["entry_id"], unique: true }])
  .skipDeletedAtIndex()
