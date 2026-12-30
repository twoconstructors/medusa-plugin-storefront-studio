import type { Page, PreviewPage } from "../lib/content"
import { Blocks } from "./blocks"
import { SiteFrame } from "./site-frame"

type Props = {
  page: Page | PreviewPage
  /**
   * The language that the visitor is in, or `""` for the original. A homepage that
   * is off in it is in the original, but what is around it is not.
   */
  locale: string
  isPreview?: boolean
}

/**
 * The same for a live page and a preview, so that they never differ. Only a form
 * cannot be sent in a preview.
 */
export function PageContent({
  page,
  locale,
  isPreview = false,
}: Props) {
  return (
    <SiteFrame locale={locale}>
      <main>
        <Blocks entry={page} locale={locale} isPreview={isPreview} />
      </main>
    </SiteFrame>
  )
}
