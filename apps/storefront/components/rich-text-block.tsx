import {
  RichText,
  type Block,
  type RichTextFields,
} from "medusa-storefront-studio-react"

export function RichTextBlock({ fields }: Block<RichTextFields>) {
  return (
    <section className="rich-text">
      <RichText content={fields.content} />
    </section>
  )
}
