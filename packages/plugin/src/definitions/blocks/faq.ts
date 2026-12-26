import { define } from "../define"
import { field } from "../fields"

export const faqBlock = define({
  type: "faq",
  label: "FAQ",
  description: "Questions that open to show the answer",
  model: "StorefrontStudioFaq",
  fields: {
    heading: field.text(),
    questions: field.list({
      itemLabel: "Question",
      required: true,
      model: "StorefrontStudioFaqItem",
      fields: {
        question: field.text({ required: true }),
        answer: field.textarea({ required: true }),
      },
    }),
  },
})
