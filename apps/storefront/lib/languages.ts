import { cache } from "react"
import { getJson } from "./medusa"

/*
 * A page in another language than the original has that language before its
 * address: `/lv/par-mums`, `/lv/products/towel`, and `/lv` for the homepage.
 */

/**
 * The codes of the store's languages. Medusa has to be asked: it goes on serving
 * the translations of a language that the store has removed, while the plugin
 * answers in the original. Asked once for each request.
 */
const getCodes = cache(async (): Promise<string[]> => {
  const { locales }: { locales: { code: string }[] } = await getJson("locales")
  return locales.map(({ code }) => code)
})

const shortOf = (code: string) => code.replace(/-.*/, "").toLowerCase()

/** `lv` for `lv-LV`, or the whole code when there is another Latvian. */
const partOf = (code: string, codes: string[]) =>
  codes.filter((other) => shortOf(other) === shortOf(code)).length > 1
    ? code.toLowerCase()
    : shortOf(code)

/** What is before the addresses in a language: `/lv`, or `""` for the original. */
export async function prefixOf(locale: string): Promise<string> {
  return locale && `/${partOf(locale, await getCodes())}`
}

/** Most addresses start with something else, and need no question to Medusa. */
const LIKE_A_LANGUAGE = /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/

/**
 * The store's own code for the language that the first part of an address names.
 * `null` when it names none.
 */
export async function languageAt(part: string): Promise<string | null> {
  if (!LIKE_A_LANGUAGE.test(part)) {
    return null
  }
  const codes = await getCodes()
  return codes.find((code) => partOf(code, codes) === part) ?? null
}

/** Gives a link of the content its place in a language. */
export type LinkTo = (url: string) => string

/**
 * Only an address of the storefront itself, such as `/about`, gets the prefix, and
 * not one that an editor typed with a language, such as `/de/ueber-uns`. Never
 * throws, so that a preview stays connected to the editor.
 */
export async function linksIn(locale: string): Promise<LinkTo> {
  if (locale === "") {
    return (url) => url
  }
  let codes = [locale]
  try {
    codes = await getCodes()
  } catch (error) {
    console.error("The languages of the store could not be loaded", error)
  }
  const prefix = `/${partOf(locale, codes)}`
  const parts = codes.map((code) => partOf(code, codes))
  return (url) => {
    const [, first] = /^\/([^/?#]*)/.exec(url) ?? []
    if (first === undefined || parts.includes(first)) {
      return url
    }
    return url === "/" ? prefix : prefix + url
  }
}
