import type { Page, PreviewPage } from "../lib/content"
import { Blocks } from "./blocks"

/** The same for a live page and a preview, so that they never differ. */
export function PageContent({ page }: { page: Page | PreviewPage }) {
  return (
    <main>
      <Blocks blocks={page.blocks} />
    </main>
  )
}
