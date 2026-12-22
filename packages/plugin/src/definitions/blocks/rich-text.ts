import { define } from "../define"
import { field } from "../fields"

export const richTextBlock = define({
  type: "rich_text",
  label: "Rich text",
  model: "StorefrontStudioRichText",
  fields: {
    content: field.richText({ required: true }),
  },
})
