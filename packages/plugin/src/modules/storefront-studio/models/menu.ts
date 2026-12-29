import { model } from "@medusajs/framework/utils"
import { entryColumns } from "../columns"

/** A published menu. The placement of its entry says where it is used. */
export const StorefrontStudioMenu = model
  .define("storefront_studio_menu", entryColumns("sfmenu"))
  .indexes([{ on: ["entry_id"], unique: true }])
  .skipDeletedAtIndex()
