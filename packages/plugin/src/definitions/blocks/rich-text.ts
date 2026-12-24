import { define } from "../define"
import { field } from "../fields"

export const richTextBlock = define({
  type: "rich_text",
  label: "Rich text",
  description: "Formatted text with headings, lists and links.",
  model: "StorefrontStudioRichText",
  fields: {
    content: field.richText({ required: true }),
  },
})
