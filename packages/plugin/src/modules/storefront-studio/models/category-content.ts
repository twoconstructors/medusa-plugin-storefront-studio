import { model } from "@medusajs/framework/utils"
import { defineModel, entryColumns } from "../columns"

/** What is published for a product category. Its entry names it. */
export const StorefrontStudioCategoryContent = defineModel(
  "storefront_studio_category_content",
  {
    ...entryColumns("sfcategory"),
    /** Tiptap's JSON document, as text. `""` when there is none. */
    description: model.text().translatable().default(""),
  }
).indexes([{ on: ["entry_id"], unique: true }])
