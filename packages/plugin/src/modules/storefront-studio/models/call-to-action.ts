import { model } from "@medusajs/framework/utils"
import { blockColumns } from "../columns"

/** A published Call to action block. */
export const StorefrontStudioCallToAction = model
  .define("storefront_studio_call_to_action", {
    ...blockColumns("sfcta"),
    heading: model.text().translatable(),
    text: model.text().translatable().default(""),
    button_label: model.text().translatable(),
    button_link: model.text().translatable(),
  })
  .indexes([{ on: ["entry_id"] }])
  .skipDeletedAtIndex()
