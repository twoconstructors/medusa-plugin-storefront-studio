import { model } from "@medusajs/framework/utils"
import { entryColumns } from "../columns"

/**
 * How far the translations of an entry's draft are in a language, for lists. A
 * language that the draft does not name has no row of its own.
 */
export const StorefrontStudioEntryTranslation = model
  .define("storefront_studio_entry_translation", {
    ...entryColumns("sftrans"),
    /** `null` for every language without a row. */
    locale: model.text().nullable(),
    /** The texts that are filled in in the original. */
    total: model.number(),
    missing: model.number(),
    outdated: model.number(),
    /** Whether the draft has the language on. */
    is_enabled: model.boolean(),
  })
  .indexes([
    // Two, because a unique index does not take two `null`s for the same.
    { on: ["entry_id"], unique: true, where: { locale: null } },
    // Also finds all rows of an entry, so it has those without a language too.
    { on: ["entry_id", "locale"], unique: true },
  ])
  .skipDeletedAtIndex()
