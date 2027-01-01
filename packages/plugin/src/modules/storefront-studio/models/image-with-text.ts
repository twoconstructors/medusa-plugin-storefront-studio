import { model } from "@medusajs/framework/utils"
import { blockColumns, defineModel } from "../columns"

/** A published Image with text block. */
export const StorefrontStudioImageWithText = defineModel(
  "storefront_studio_image_with_text",
  {
    ...blockColumns("sfimagetext"),
    image: model.text().translatable(),
    heading: model.text().translatable(),
    text: model.text().translatable(),
    /** One of the options of its definition, which is what checks it. */
    image_side: model.text().default("left"),
    button_label: model.text().translatable().default(""),
    button_link: model.text().translatable().default(""),
  }
).indexes([{ on: ["entry_id"] }])
