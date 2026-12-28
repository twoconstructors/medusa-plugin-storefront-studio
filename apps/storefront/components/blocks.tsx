import {
  ContentBlocks,
  type Block,
  type BlockComponents,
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
  product_grid: ProductGrid,
  image_with_text: ImageWithText,
  rich_text: RichTextBlock,
  faq: Faq,
  call_to_action: CallToAction,
  // The store's own blocks, from its Medusa config.
  testimonial: Testimonial,
  team: Team,
}

/** The blocks of a page or of a product's description. */
export function Blocks({ blocks }: { blocks: Block[] }) {
  return <ContentBlocks blocks={blocks} components={components} />
}
