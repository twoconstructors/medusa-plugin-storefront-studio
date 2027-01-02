import type { ReactNode } from "react"
import { getMenu, getSettings } from "../lib/content"
import { linksIn } from "../lib/languages"
import type { Version } from "../lib/versions"
import { LanguageSwitcher } from "./language-switcher"
import { SiteFooter } from "./site-footer"
import { SiteHeader } from "./site-header"

type Props = {
  /** The language that the visitor is in, or `""` for the original. */
  locale: string
  /** The languages that the page is in, and the one that it is shown in. */
  languages?: { versions: Version[]; locale: string }
  children: ReactNode
}

/**
 * What every page shares, around a page. Not in `app/layout.tsx`, which cannot
 * know the page's other languages. Without site settings and menus, there is only the
 * page.
 */
export async function SiteFrame({ locale, languages, children }: Props) {
  const [settings, header, footer, linkTo] = await Promise.all([
    getSettings(locale),
    getMenu("header", locale),
    getMenu("footer", locale),
    linksIn(locale),
  ])
  const fields = settings && settings.fields
  return (
    <>
      {languages && <LanguageSwitcher {...languages} />}
      <SiteHeader fields={fields} menu={header} linkTo={linkTo} />
      {children}
      <SiteFooter fields={fields} menu={footer} linkTo={linkTo} />
    </>
  )
}
