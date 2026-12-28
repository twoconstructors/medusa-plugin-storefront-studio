import {
  ContentBlocks,
  type Block,
  type BlockComponents,
  type ProductGridFields,
} from "medusa-storefront-studio-react"
import { CallToAction } from "./call-to-action"
import { Faq } from "./faq"
import { Hero } from "./hero"
import { ImageWithText } from "./image-with-text"
import { ProductGrid } from "./product-grid"
import { RichTextBlock } from "./rich-text-block"
import { Team } from "./team"
import { Testimonial } from "./testimonial"

const components: BlockComponents = {
  hero: Hero,
  image_with_text: ImageWithText,
  rich_text: RichTextBlock,
  faq: Faq,
  call_to_action: CallToAction,
  // The store's own blocks, from its Medusa config.
  testimonial: Testimonial,
  team: Team,
}

type Content = { blocks: Block[]; locale: string | null }

/** The blocks of a page or of a product's description, in its language. */
export function Blocks({ entry: { blocks, locale } }: { entry: Content }) {
  // The texts of the others are in the entry. A grid asks Medusa for its own.
  const Grid = (block: Block<ProductGridFields>) => (
    <ProductGrid {...block} locale={locale ?? ""} />
  )
  return (
    <ContentBlocks
      blocks={blocks}
      components={{ ...components, product_grid: Grid }}
    />
  )
}
