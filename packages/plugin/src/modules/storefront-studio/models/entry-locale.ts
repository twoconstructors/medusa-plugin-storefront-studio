import { model } from "@medusajs/framework/utils"
import { entryColumns } from "../columns"

/**
 * What is live of an entry in a translated language: its address there, and
 * whether it is on. A language without a row is on, at the original's address.
 */
export const StorefrontStudioEntryLocale = model
  .define("storefront_studio_entry_locale", {
    ...entryColumns("sfloc"),
    locale: model.text(),
    /** `null` for the original's address. */
    slug: model.text().nullable(),
    is_enabled: model.boolean().default(false),
  })
  .indexes([
    { on: ["entry_id", "locale"], unique: true },
    // The address first, because it is also looked up in every language at once.
    // Not unique: two channels may each have a page with one address.
    { on: ["slug", "locale"], where: { slug: { $ne: null } } },
  ])
  .skipDeletedAtIndex()
