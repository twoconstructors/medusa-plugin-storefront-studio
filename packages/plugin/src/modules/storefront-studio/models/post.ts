import { model } from "@medusajs/framework/utils"
import { entryColumns } from "../columns"

/** The published fields of a post of the blog. */
export const StorefrontStudioPost = model
  .define("storefront_studio_post", {
    ...entryColumns("sfpost"),
    excerpt: model.text().translatable().default(""),
    cover: model.text().translatable().default(""),
    author: model.text().translatable().default(""),
    /** A day such as `2027-01-31`, which a publish always fills in. */
    date: model.text().default(""),
    /** The ids of entries, in order. One can be gone, or not live. */
    categories: model.array(),
    seo_title: model.text().translatable().default(""),
    seo_description: model.text().translatable().default(""),
    seo_image: model.text().translatable().default(""),
    hide_from_search: model.boolean().default(false),
  })
  .indexes([{ on: ["entry_id"], unique: true }])
  .skipDeletedAtIndex()
