import { define } from "../define"
import { field } from "../fields"

export const richTextBlock = define({
  type: "rich_text",
  label: "Rich text",
  description: "Headings, paragraphs, lists and links",
  model: "StorefrontStudioRichText",
  fields: {
    content: field.richText({ label: "Text", required: true }),
  },
})
