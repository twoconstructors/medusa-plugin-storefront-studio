import { model } from "@medusajs/framework/utils"
import { defineModel, itemColumns } from "../columns"

/** A question of a published FAQ block. */
export const StorefrontStudioFaqItem = defineModel(
  "storefront_studio_faq_item",
  {
    ...itemColumns("sffaqitem"),
    question: model.text().translatable(),
    answer: model.text().translatable(),
  }
).indexes([{ on: ["entry_id"] }])
