import { model } from "@medusajs/framework/utils"
import { blockColumns } from "../columns"

/** A published Contact form block. */
export const StorefrontStudioContactForm = model
  .define("storefront_studio_contact_form", {
    ...blockColumns("sfcontact"),
    heading: model.text().translatable(),
    intro: model.text().translatable().default(""),
    /** What a visitor reads once the message is sent. */
    success_message: model.text().translatable(),
  })
  .indexes([{ on: ["entry_id"] }])
  .skipDeletedAtIndex()
