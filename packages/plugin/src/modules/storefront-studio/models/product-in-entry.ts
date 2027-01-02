import { model } from "@medusajs/framework/utils"
import { defineModel } from "../columns"
import { StorefrontStudioEntry } from "./entry"

/**
 * A product of Medusa that a live entry shows, in one of its own fields, of its blocks
 * or of the items in both. It is gone with the entry.
 */
export const StorefrontStudioProductInEntry = defineModel(
  "storefront_studio_product_in_entry",
  {
    id: model.id({ prefix: "sfproductin" }).primaryKey(),
    /** As `entry_id`. */
    entry: model.belongsTo(() => StorefrontStudioEntry, {
      mappedBy: "products",
    }),
    /**
     * What the row with the field is, as Medusa's translations name it, such as
     * `storefront_studio_product_grid`. It can be a model of the store.
     */
    reference: model.text(),
    /** The id of that row. */
    reference_id: model.text(),
    /** The name of the field. */
    field: model.text(),
    product_id: model.text(),
    /** The product's place in the field. */
    rank: model.number(),
  }
).indexes([
  {
    // PostgreSQL cuts the generated name at 63 characters.
    name: "IDX_storefront_studio_product_in_entry_unique",
    // With `reference`: a store can give a block another model, and the rows of the
    // old one stay, as its own table does.
    on: ["reference", "reference_id", "field", "product_id"],
    unique: true,
  },
  // For the entries that show a product.
  { on: ["product_id"] },
])
