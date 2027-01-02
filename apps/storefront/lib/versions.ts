import type { Alternate } from "medusa-storefront-studio-react"
import type { Metadata } from "next"
import { getCodes, prefixOf } from "./languages"
import { defaultLocale, siteUrl } from "./settings"
import { SHOP } from "./shops"

/** A page in one of its languages. */
export type Version = {
  /** The language, or `""` for the original, as everywhere in this storefront. */
  locale: string
  /** The code of its language, or `null` for an original that the store does not name. */
  code: string | null
  /** Its address in this storefront. */
  path: string
}

/** Where an entry of each type is, as the plugin's option `paths` says. */
const PATHS: Record<string, (slug: string) => string> = {
  page: (slug) => `/${slug}`,
  post: (slug) => `/blog/${slug}`,
  post_category: (slug) => `/blog/categories/${slug}`,
  [SHOP]: (slug) => `/locations/${slug}`,
}

/** The languages that an entry is live in, the original first. */
export const versionsOf = ({
  type,
  is_homepage,
  alternates,
}: {
  type: string
  is_homepage: boolean
  alternates: Alternate[]
}): Promise<Version[]> =>
  Promise.all(
    alternates.map(({ locale: code, slug }, index) =>
      versionIn(
        // The original has no language before its address.
        index === 0 ? "" : (code ?? ""),
        code,
        is_homepage ? "/" : PATHS[type](slug)
      )
    )
  )

/**
 * For what has the same address in every language of the store, such as a product or
 * a list. Medusa shows the original of each text that it has no translation of.
 */
export async function versionsAt(path: string): Promise<Version[]> {
  const original = defaultLocale()
  const others = (await getCodes()).filter((code) => code !== original)
  return await Promise.all([
    versionIn("", original, path),
    ...others.map((code) => versionIn(code, code, path)),
  ])
}

async function versionIn(
  locale: string,
  code: string | null,
  path: string
): Promise<Version> {
  const prefix = await prefixOf(locale)
  return { locale, code, path: path === "/" ? prefix || "/" : prefix + path }
}

/**
 * The one that is shown in a language. The original for a language that is not among
 * them, such as `en` in `/en/blog` when the originals are in English.
 */
export const versionFor = (versions: Version[], locale: string) =>
  versions.find((version) => version.locale === locale) ?? versions.at(0)

/**
 * Tells search engines which address is the page's own, and where it is in other
 * languages. `locale` is the language that the page is shown in, which is the
 * original's for a homepage that is off in the visitor's. Nothing without
 * `STOREFRONT_URL`, because both need whole addresses. The second `page` of a list
 * and those after it have an address of their own, but other languages can have other
 * entries on them.
 */
export function alternatesOf(
  versions: Version[],
  locale: string,
  page = 1
): Metadata["alternates"] {
  const site = siteUrl()
  const shown = versionFor(versions, locale)
  if (!site || !shown) {
    return undefined
  }
  const addressOf = ({ path }: Version) => new URL(path, site).href
  if (page > 1) {
    return { canonical: `${addressOf(shown)}?page=${page}` }
  }
  return {
    canonical: addressOf(shown),
    languages:
      versions.length > 1
        ? {
            ...Object.fromEntries(
              versions.flatMap((version) =>
                version.code ? [[version.code, addressOf(version)]] : []
              )
            ),
            // For visitors of every other language.
            "x-default": addressOf(versions[0]),
          }
        : undefined,
  }
}
