import { define } from "../define"
import { field } from "../fields"

export const imageWithTextBlock = define({
  type: "image_with_text",
  label: "Image with text",
  description: "An image on the left or right of a text",
  model: "StorefrontStudioImageWithText",
  fields: {
    image: field.image({ required: true }),
    heading: field.text({ required: true }),
    text: field.textarea({ required: true }),
    image_side: field.select({
      options: [
        { value: "left", label: "Left" },
        { value: "right", label: "Right" },
      ],
    }),
    button_label: field.text(),
    button_link: field.link(),
  },
  together: [["button_label", "button_link"]],
})
