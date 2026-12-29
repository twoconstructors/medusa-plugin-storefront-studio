import type { Page, PreviewPage } from "../lib/content"
import { Blocks } from "./blocks"
import { SiteFrame } from "./site-frame"

/** The same for a live page and a preview, so that they never differ. */
export function PageContent({ page }: { page: Page | PreviewPage }) {
  return (
    <SiteFrame locale={page.locale}>
      <main>
        <Blocks entry={page} />
      </main>
    </SiteFrame>
  )
}
