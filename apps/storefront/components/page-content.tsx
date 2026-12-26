import {
  ContentBlocks,
  type BlockComponents,
} from "medusa-storefront-studio-react"
import type { Page, PreviewPage } from "../lib/content"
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

/** The same for a live page and a preview, so that they never differ. */
export function PageContent({ page }: { page: Page | PreviewPage }) {
  return (
    <main>
      <ContentBlocks blocks={page.blocks} components={components} />
    </main>
  )
}
