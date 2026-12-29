import { model } from "@medusajs/framework/utils"
import { typeItemColumns } from "../columns"

/** An item of a published menu. */
export const StorefrontStudioMenuItem = model
  .define("storefront_studio_menu_item", {
    ...typeItemColumns("sfmenuitem"),
    label: model.text().translatable().default(""),
    link: model.text().translatable().default(""),
    /** It is below the nearest item before it with a smaller depth. */
    depth: model.number().default(0),
  })
  .indexes([{ on: ["entry_id"] }])
  .skipDeletedAtIndex()
