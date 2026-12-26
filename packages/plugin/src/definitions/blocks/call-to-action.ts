import { define } from "../define"
import { field } from "../fields"

export const callToActionBlock = define({
  type: "call_to_action",
  label: "Call to action",
  description: "A short heading and one button",
  model: "StorefrontStudioCallToAction",
  fields: {
    heading: field.text({ required: true }),
    text: field.textarea(),
    button_label: field.text({ required: true }),
    button_link: field.link({ required: true }),
  },
  together: [["button_label", "button_link"]],
})
