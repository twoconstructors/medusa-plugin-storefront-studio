import { model } from "@medusajs/framework/utils"
import { blockColumns, itemColumns } from "medusa-plugin-storefront-studio/blocks"

/** Where Medusa looks for models. */
export const Note = model.define("note", {
  ...blockColumns("note"),
  body: model.text(),
})
export const NoteLine = model.define("note_line", {
  ...itemColumns("noteline"),
  body: model.text(),
})

/** Not in the module's service. */
export const Spare = model.define("spare", {
  ...blockColumns("spare"),
  body: model.text(),
})
