import { model } from "@medusajs/framework/utils"
import { blockColumns } from "../columns"

/** A published Hero block. */
export const StorefrontStudioHero = model
  .define("storefront_studio_hero", {
    ...blockColumns("sfhero"),
    heading: model.text().translatable(),
    text: model.text().translatable().default(""),
    image: model.text().translatable().default(""),
    button_label: model.text().translatable().default(""),
    button_link: model.text().translatable().default(""),
  })
  .indexes([{ on: ["entry_id"] }])
  .skipDeletedAtIndex()
