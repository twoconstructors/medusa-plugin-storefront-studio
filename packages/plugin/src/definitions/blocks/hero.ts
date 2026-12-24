import { define } from "../define"
import { field } from "../fields"

export const heroBlock = define({
  type: "hero",
  label: "Hero",
  description: "Large heading, text, image and a button",
  model: "StorefrontStudioHero",
  fields: {
    heading: field.text({ required: true }),
    text: field.textarea(),
    image: field.image(),
    button_label: field.text(),
    button_link: field.link(),
  },
  together: [["button_label", "button_link"]],
})
