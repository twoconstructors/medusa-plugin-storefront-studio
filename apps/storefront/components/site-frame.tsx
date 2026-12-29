import type { ReactNode } from "react"
import { getSettings } from "../lib/content"
import { SiteFooter } from "./site-footer"
import { SiteHeader } from "./site-header"

type Props = {
  /** The language of the page, or `null` for the original. */
  locale: string | null
  children: ReactNode
}

/**
 * What every page shares, around a page. Not in `app/layout.tsx`, which cannot
 * know the page's language. Without site settings, there is only the page.
 */
export async function SiteFrame({ locale, children }: Props) {
  const settings = await getSettings(locale ?? "")
  return (
    <>
      {settings && <SiteHeader fields={settings.fields} />}
      {children}
      {settings && <SiteFooter fields={settings.fields} />}
    </>
  )
}
