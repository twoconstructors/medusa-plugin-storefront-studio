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
}

/** The same for a live page and a preview, so that they never differ. */
export function PageContent({ page, locale }: Props) {
  return (
    <SiteFrame locale={locale}>
      <main>
        <Blocks entry={page} locale={locale} />
      </main>
    </SiteFrame>
  )
}
