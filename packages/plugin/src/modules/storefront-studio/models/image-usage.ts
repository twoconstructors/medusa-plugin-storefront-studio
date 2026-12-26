import { model } from "@medusajs/framework/utils"
import { entryColumns } from "../columns"

/**
 * An image of the library that a version of an entry names, in a field or in a
 * translation of one. The draft is a version too.
 */
export const StorefrontStudioImageUsage = model
  .define("storefront_studio_image_usage", {
    ...entryColumns("sfimguse"),
    image_id: model.text(),
    version_id: model.text(),
  })
  .indexes([
    // Also finds the rows of a version that is saved again.
    { on: ["version_id", "image_id"], unique: true },
    { on: ["image_id"] },
    { on: ["entry_id"] },
  ])
  .skipDeletedAtIndex()
