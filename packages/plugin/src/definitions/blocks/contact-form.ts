import { define } from "../define"
import { field } from "../fields"

/** What a visitor fills in is fixed, and its labels are the storefront's. */
export const contactFormBlock = define({
  type: "contact_form",
  label: "Contact form",
  description: "Messages arrive under Form messages",
  model: "StorefrontStudioContactForm",
  fields: {
    heading: field.text({ required: true }),
    intro: field.textarea(),
    success_message: field.textarea({
      label: "Message after sending",
      required: true,
    }),
  },
})
