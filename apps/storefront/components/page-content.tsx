import type { Page, PreviewPage } from "../lib/content"
import { langOf } from "../lib/languages"
import { versionsOf } from "../lib/versions"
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
export async function PageContent({
  page,
  locale,
  isPreview = false,
}: Props) {
  const shownIn = page.locale ?? ""
  return (
    <SiteFrame
      locale={locale}
      languages={{ versions: await versionsOf(page), locale: shownIn }}
    >
      <main
        lang={
          shownIn === locale
            ? undefined
            : langOf(shownIn, page.alternates[0]?.locale)
        }
      >
        <Blocks entry={page} locale={locale} isPreview={isPreview} />
      </main>
    </SiteFrame>
  )
}
