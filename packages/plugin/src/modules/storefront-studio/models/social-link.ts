import { model } from "@medusajs/framework/utils"
import { entryItemColumns } from "../columns"

/** A link to a social network in published site settings. */
export const StorefrontStudioSocialLink = model
  .define("storefront_studio_social_link", {
    ...entryItemColumns("sfsocial"),
    /** One of the options of its definition, which is what checks it. */
    network: model.text().default("instagram"),
    link: model.text().translatable(),
  })
  .indexes([{ on: ["entry_id"] }])
  .skipDeletedAtIndex()
