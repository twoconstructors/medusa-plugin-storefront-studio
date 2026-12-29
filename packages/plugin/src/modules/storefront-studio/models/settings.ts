import { model } from "@medusajs/framework/utils"
import { entryColumns } from "../columns"

/** Published site settings. The placement of their entry says whose they are. */
export const StorefrontStudioSettings = model
  .define("storefront_studio_settings", {
    ...entryColumns("sfsettings"),
    site_name: model.text().translatable(),
    logo: model.text().translatable().default(""),
    footer_text: model.text().translatable().default(""),
    email: model.text().translatable().default(""),
    phone: model.text().translatable().default(""),
    announcement: model.text().translatable().default(""),
    seo_title: model.text().translatable().default(""),
    seo_description: model.text().translatable().default(""),
    seo_image: model.text().translatable().default(""),
  })
  .indexes([{ on: ["entry_id"], unique: true }])
  .skipDeletedAtIndex()
