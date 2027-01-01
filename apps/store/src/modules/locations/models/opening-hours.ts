import { model } from "@medusajs/framework/utils"
import { entryItemColumns } from "medusa-plugin-storefront-studio/content-types"

/** When a published shop location is open, such as from Monday to Friday. */
export const OpeningHours = model
  .define("opening_hours", {
    ...entryItemColumns("shophours"),
    days: model.text().translatable(),
    hours: model.text().translatable().default(""),
  })
  .indexes([{ on: ["entry_id"] }])
