import { locale as rootLocale } from "next/root-params"
import { cache } from "react"
import { codeAt, isLikeALanguage, ORIGINAL, partOf } from "./language-codes"
import { cachedClient } from "./medusa"
import { defaultLocale } from "./settings"

/** What the originals are in when nobody has said it. */
const USUAL_LANGUAGE = "en"

/** In seconds. The store tells nobody when its languages change. */
const MAX_AGE = 60

/** For when Medusa does not answer. */
let lastCodes: string[] = []

/**
 * The codes of the store's languages. Medusa has to be asked: it goes on serving
 * the translations of a language that the store has removed, while the plugin
 * answers in the original. The last ones when it cannot be asked, so that a page
 * does not fail for it. Asked once for each request.
 */
export const getCodes = cache(async (): Promise<string[]> => {
  try {
    const { locales } = await cachedClient(MAX_AGE).fetch<{
      locales: { code: string }[]
    }>("/store/locales")
    lastCodes = locales.map(({ code }) => code)
  } catch (error) {
    console.error("The languages of the store could not be loaded", error)
  }
  return lastCodes
})

/**
 * The language that the visitor is in, or `""` for the original. Not for the preview
 * page, which is not in `app/[locale]`.
 */
export async function visitorLocale(): Promise<string> {
  const locale = await rootLocale()
  return !locale || locale === ORIGINAL ? "" : locale
}

/** The name that a language has in itself, such as "latviešu". */
export function nameOf(code: string | null): string {
  const known = code ?? USUAL_LANGUAGE
  return new Intl.DisplayNames(known, { type: "language" }).of(known) ?? known
}

/** For the attribute `lang` of a page in this language, or `""` for the original. */
export const langOf = (locale: string) =>
  locale || defaultLocale() || USUAL_LANGUAGE

/** With the visitor's own, which Medusa had a moment ago. */
async function codesWith(locale: string): Promise<string[]> {
  const codes = await getCodes()
  return codes.includes(locale) ? codes : [...codes, locale]
}

/** What is before the addresses in a language: `/lv`, or `""` for the original. */
export async function prefixOf(locale: string): Promise<string> {
  return locale && `/${partOf(locale, await codesWith(locale))}`
}

/**
 * The store's own code for the language that the first part of an address names.
 * `null` when it names none.
 */
export const languageAt = async (part: string): Promise<string | null> =>
  isLikeALanguage(part) ? codeAt(part, await getCodes()) : null

/** Gives a link of the content its place in a language. */
export type LinkTo = (url: string) => string

/**
 * Only an address of the storefront itself, such as `/about`, gets the prefix, and
 * not one that an editor typed with a language, such as `/de/ueber-uns`.
 */
export async function linksIn(locale: string): Promise<LinkTo> {
  if (locale === "") {
    return (url) => url
  }
  const codes = await codesWith(locale)
  const prefix = await prefixOf(locale)
  const parts = codes.map((code) => partOf(code, codes))
  return (url) => {
    const [, first] = /^\/([^/?#]*)/.exec(url) ?? []
    if (first === undefined || parts.includes(first)) {
      return url
    }
    return url === "/" ? prefix : prefix + url
  }
}
