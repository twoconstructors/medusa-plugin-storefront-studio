import { model } from "@medusajs/framework/utils"
import { blockColumns, defineModel } from "../columns"

/** A published Rich text block. */
export const StorefrontStudioRichText = defineModel(
  "storefront_studio_rich_text",
  {
    ...blockColumns("sfrich"),
    /** Tiptap's JSON document, as text. */
    content: model.text().translatable(),
  }
).indexes([{ on: ["entry_id"] }])
