import { model } from "@medusajs/framework/utils"
import { blockColumns } from "../columns"

/** A published FAQ block. Its questions are in a table of their own. */
export const StorefrontStudioFaq = model
  .define("storefront_studio_faq", {
    ...blockColumns("sffaq"),
    heading: model.text().translatable().default(""),
  })
  .indexes([{ on: ["entry_id"] }])
  .skipDeletedAtIndex()
