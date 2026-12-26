import { model } from "@medusajs/framework/utils"
import { blockColumns } from "medusa-plugin-storefront-studio/blocks"

export * from "./note"
export * from "./more/deep-line"

/** Medusa skips this file. */
export const InIndex = model.define("in_index", {
  ...blockColumns("inindex"),
  body: model.text(),
})
