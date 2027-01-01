import { model } from "@medusajs/framework/utils"
import { entryColumns } from "../columns"

/** What is published for a product category. Its entry names it. */
export const StorefrontStudioCategoryContent = model
  .define("storefront_studio_category_content", {
    ...entryColumns("sfcategory"),
    /** Tiptap's JSON document, as text. `""` when there is none. */
    description: model.text().translatable().default(""),
  })
  .indexes([{ on: ["entry_id"], unique: true }])
  .skipDeletedAtIndex()
