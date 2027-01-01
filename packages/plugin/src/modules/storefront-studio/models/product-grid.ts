import { model } from "@medusajs/framework/utils"
import { blockColumns } from "../columns"

/**
 * A published Product grid block. Its definition checks what the columns hold. The
 * chosen products are in a table of their own.
 */
export const StorefrontStudioProductGrid = model
  .define("storefront_studio_product_grid", {
    ...blockColumns("sfproductgrid"),
    heading: model.text().translatable().default(""),
    /** Whether the chosen products count or the collection, which keeps its value. */
    source: model.text().default("products"),
    /** The id of a collection of Medusa, or `""`. */
    collection: model.text().default(""),
    limit: model.number().default(8),
  })
  .indexes([{ on: ["entry_id"] }])
  .skipDeletedAtIndex()
