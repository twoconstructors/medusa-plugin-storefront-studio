import { model } from "@medusajs/framework/utils"
import { entryColumns } from "../columns"

/** What is published for a collection. Its entry names it. */
export const StorefrontStudioCollectionContent = model
  .define("storefront_studio_collection_content", {
    ...entryColumns("sfcollection"),
    /** Tiptap's JSON document, as text. `""` when there is none. */
    description: model.text().translatable().default(""),
  })
  .indexes([{ on: ["entry_id"], unique: true }])
  .skipDeletedAtIndex()
