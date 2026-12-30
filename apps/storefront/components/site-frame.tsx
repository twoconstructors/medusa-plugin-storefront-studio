import type { ReactNode } from "react"
import { getMenu, getSettings } from "../lib/content"
import { linksIn } from "../lib/languages"
import { SiteFooter } from "./site-footer"
import { SiteHeader } from "./site-header"

type Props = {
  /** The language that the visitor is in, or `""` for the original. */
  locale: string
  children: ReactNode
}

/**
 * What every page shares, around a page. Not in `app/layout.tsx`, which cannot
 * know the page's language. Without site settings and menus, there is only the
 * page.
 */
export async function SiteFrame({ locale, children }: Props) {
  const [settings, header, footer, linkTo] = await Promise.all([
    getSettings(locale),
    getMenu("header", locale),
    getMenu("footer", locale),
    linksIn(locale),
  ])
  const fields = settings && settings.fields
  return (
    <>
      <SiteHeader fields={fields} menu={header} linkTo={linkTo} />
      {children}
      <SiteFooter fields={fields} menu={footer} linkTo={linkTo} />
    </>
  )
}
