import { model } from "@medusajs/framework/utils"
import { defineModel, entryColumns } from "../columns"

/** The published fields of a page. */
export const StorefrontStudioPage = defineModel("storefront_studio_page", {
  ...entryColumns("sfpage"),
  seo_title: model.text().translatable().default(""),
  seo_description: model.text().translatable().default(""),
  seo_image: model.text().translatable().default(""),
  hide_from_search: model.boolean().default(false),
}).indexes([{ on: ["entry_id"], unique: true }])
