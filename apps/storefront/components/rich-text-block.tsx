import {
  RichText,
  type Block,
  type RichTextFields,
} from "medusa-storefront-studio-react"
import type { InLanguage } from "./blocks"

export function RichTextBlock({
  fields,
  linkTo,
}: Block<RichTextFields> & InLanguage) {
  return (
    <section className="rich-text">
      <RichText content={fields.content} linkTo={linkTo} />
    </section>
  )
}
