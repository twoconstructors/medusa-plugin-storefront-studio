import type { Page, PreviewPage } from "../lib/content"
import { Blocks } from "./blocks"
import { SiteFrame } from "./site-frame"

/**
 * The same for a live page and a preview, so that they never differ. Only a form
 * cannot be sent in a preview.
 */
export function PageContent({
  page,
  isPreview = false,
}: {
  page: Page | PreviewPage
  isPreview?: boolean
}) {
  return (
    <SiteFrame locale={page.locale}>
      <main>
        <Blocks entry={page} isPreview={isPreview} />
      </main>
    </SiteFrame>
  )
}
