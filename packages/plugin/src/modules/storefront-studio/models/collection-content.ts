import { model } from "@medusajs/framework/utils"
import { defineModel, entryColumns } from "../columns"

/** What is published for a collection. Its entry names it. */
export const StorefrontStudioCollectionContent = defineModel(
  "storefront_studio_collection_content",
  {
    ...entryColumns("sfcollection"),
    /** Tiptap's JSON document, as text. `""` when there is none. */
    description: model.text().translatable().default(""),
  }
).indexes([{ on: ["entry_id"], unique: true }])
