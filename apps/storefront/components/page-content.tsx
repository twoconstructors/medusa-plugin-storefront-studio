import {
  ContentBlocks,
  type BlockComponents,
} from "medusa-storefront-studio-react"
import type { Page, PreviewPage } from "../lib/content"
import { Hero } from "./hero"
import { RichTextBlock } from "./rich-text-block"

const components: BlockComponents = { hero: Hero, rich_text: RichTextBlock }

/** The same for a live page and a preview, so that they never differ. */
export function PageContent({ page }: { page: Page | PreviewPage }) {
  return (
    <main>
      <ContentBlocks blocks={page.blocks} components={components} />
    </main>
  )
}
