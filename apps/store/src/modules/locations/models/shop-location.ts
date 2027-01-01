import { model } from "@medusajs/framework/utils"
import { entryColumns } from "medusa-plugin-storefront-studio/content-types"

/** A published shop location. Its opening hours are in a table of their own. */
export const ShopLocation = model
  .define("shop_location", {
    ...entryColumns("shoploc"),
    address: model.text(),
    phone: model.text().default(""),
    photo: model.text().default(""),
    summary: model.text().translatable().default(""),
    opened_on: model.text().default(""),
    seo_title: model.text().translatable().default(""),
    seo_description: model.text().translatable().default(""),
    seo_image: model.text().translatable().default(""),
    hide_from_search: model.boolean().default(false),
  })
  .indexes([{ on: ["entry_id"], unique: true }])
