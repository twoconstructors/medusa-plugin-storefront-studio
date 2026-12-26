import { model } from "@medusajs/framework/utils"
import { itemColumns } from "medusa-plugin-storefront-studio/blocks"

/** Medusa skips this folder. */
export const DeepLine = model.define("deep_line", {
  ...itemColumns("deepline"),
  body: model.text(),
})
