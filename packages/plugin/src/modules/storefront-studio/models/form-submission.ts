import { model } from "@medusajs/framework/utils"
import { defineModel } from "../columns"

/**
 * A message that a visitor sent through a contact form. It has the id of its entry
 * and is still not one of the entry's rows: it stays when the entry is deleted.
 */
export const StorefrontStudioFormSubmission = defineModel(
  "storefront_studio_form_submission",
  {
    id: model.id({ prefix: "sfmessage" }).primaryKey(),
    /** Where it was sent from. The entry and the block can be gone by now. */
    entry_id: model.text(),
    entry_type: model.text(),
    block_id: model.text(),
    /** As it was then, in the original. For a description, that of its product. */
    entry_title: model.text().default(""),
    /** The language that the form was shown in. `null` for the original. */
    locale: model.text().nullable(),
    /** `null` when it could have been one of several. */
    sales_channel_id: model.text().nullable(),
    name: model.text(),
    email: model.text(),
    message: model.text(),
  }
  // For the limit of a form, which counts its last hour.
).indexes([{ on: ["block_id", "created_at"] }])
