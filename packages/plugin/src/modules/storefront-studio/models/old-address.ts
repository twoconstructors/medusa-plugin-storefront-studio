import { model } from "@medusajs/framework/utils"
import { entryColumns } from "../columns"

/**
 * An address that an entry had while it was live, and does not have any more, in
 * a language. Visitors who open it are sent to where the entry is now.
 */
export const StorefrontStudioOldAddress = model
  .define("storefront_studio_old_address", {
    ...entryColumns("sfold"),
    /** `null` for the original's, which counts in every language. */
    locale: model.text().nullable(),
    /** The whole address, without the leading slash. */
    slug: model.text(),
    stopped_at: model.dateTime(),
  })
  .indexes([{ on: ["entry_id"] }, { on: ["slug"] }])
  .skipDeletedAtIndex()
