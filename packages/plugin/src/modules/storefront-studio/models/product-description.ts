import { model } from "@medusajs/framework/utils"
import { entryColumns } from "../columns"

/** The published description of a product. Its entry names the product. */
export const StorefrontStudioProductDescription = model
  .define("storefront_studio_product_description", {
    ...entryColumns("sfproduct"),
    /** Tiptap's JSON document, as text. */
    description: model.text().translatable(),
  })
  .indexes([{ on: ["entry_id"], unique: true }])
  .skipDeletedAtIndex()
