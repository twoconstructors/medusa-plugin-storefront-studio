import { model } from "@medusajs/framework/utils"
import { entryColumns } from "../columns"

/** An entry's address in a translated language, and whether that is live. */
export const StorefrontStudioEntryLocale = model
  .define("storefront_studio_entry_locale", {
    ...entryColumns("sfloc"),
    locale: model.text(),
    slug: model.text().nullable(),
    is_enabled: model.boolean().default(false),
  })
  .indexes([{ on: ["entry_id", "locale"], unique: true }])
  .skipDeletedAtIndex()
