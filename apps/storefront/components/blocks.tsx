import type { ComponentType } from "react"
import {
  ContentBlocks,
  type Block,
  type BlockComponents,
  type BuiltInBlockComponents,
  type ContactFormFields,
} from "medusa-storefront-studio-react"
import { linksIn, type LinkTo } from "../lib/languages"
import { CallToAction } from "./call-to-action"
import { ContactForm } from "./contact-form"
import { Faq } from "./faq"
import { Hero } from "./hero"
import { ImageWithText } from "./image-with-text"
import { ProductGrid } from "./product-grid"
import { RichTextBlock } from "./rich-text-block"
import { Team } from "./team"
import { Testimonial } from "./testimonial"

/** What a block gets besides its own fields. */
export type InLanguage = {
  /** That of the content, or `""` for the original. */
  locale: string
  /** For each link, so that a visitor stays in the language. */
  linkTo: LinkTo
}

type Props = {
  entry: { id: string; blocks: Block[]; locale: string | null }
  /** The language that the visitor is in, or `""` for the original. */
  locale: string
  isPreview: boolean
}

/** The blocks of a page or of a product's description, in its language. */
export async function Blocks({
  entry: { id, blocks, locale },
  isPreview,
  ...visitor
}: Props) {
  const language: InLanguage = {
    locale: locale ?? "",
    linkTo: await linksIn(visitor.locale),
  }
  /** The component with the language, as `ContentBlocks` takes it. */
  const within = <Fields,>(
    Component: ComponentType<Block<Fields> & InLanguage>
  ) =>
    function InItsLanguage(block: Block<Fields>) {
      return <Component {...block} {...language} />
    }
  const Form = ({ id: blockId, fields }: Block<ContactFormFields>) => (
    <ContactForm
      fields={fields}
      place={{ entryId: id, blockId, locale }}
      isPreview={isPreview}
    />
  )
  const builtIn: BuiltInBlockComponents = {
    hero: within(Hero),
    product_grid: within(ProductGrid),
    image_with_text: within(ImageWithText),
    rich_text: within(RichTextBlock),
    faq: Faq,
    call_to_action: within(CallToAction),
    contact_form: Form,
  }
  const components: BlockComponents = {
    ...builtIn,
    // The store's own blocks, from its Medusa config.
    testimonial: Testimonial,
    team: Team,
  }
  return <ContentBlocks blocks={blocks} components={components} />
}
