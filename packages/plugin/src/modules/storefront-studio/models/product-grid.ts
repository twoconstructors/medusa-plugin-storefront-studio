import { model } from "@medusajs/framework/utils"
import { blockColumns } from "../columns"

/** A published Product grid block. Its definition checks what the columns hold. */
export const StorefrontStudioProductGrid = model
  .define("storefront_studio_product_grid", {
    ...blockColumns("sfproductgrid"),
    heading: model.text().translatable().default(""),
    /** Which of the two next columns counts. The other one keeps its value. */
    source: model.text().default("products"),
    /** The ids of products of Medusa, in order. */
    products: model.array(),
    /** The id of a collection of Medusa, or `""`. */
    collection: model.text().default(""),
    limit: model.number().default(8),
  })
  .indexes([{ on: ["entry_id"] }])
  .skipDeletedAtIndex()
