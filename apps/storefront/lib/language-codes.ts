/*
 * A page in another language than the original has that language before its
 * address: `/lv/par-mums`, `/lv/products/towel`, and `/lv` for the homepage.
 * `../proxy.ts` takes it off, and gives the language to the routes in `app/[locale]`.
 */

/**
 * The first part of a route for the original. The address of a page never leads to
 * it, because the proxy puts a language or this before every address.
 */
export const ORIGINAL = "original"

const shortOf = (code: string) => code.split("-")[0].toLowerCase()

/** `lv` for `lv-LV`, or the whole code when there is another Latvian. */
export const partOf = (code: string, codes: string[]) =>
  codes.filter((other) => shortOf(other) === shortOf(code)).length > 1
    ? code.toLowerCase()
    : shortOf(code)

/** Most addresses start with something else, and need no question to Medusa. */
const LIKE_A_LANGUAGE = /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/

export const isLikeALanguage = (part: string) => LIKE_A_LANGUAGE.test(part)

/** The store's own code for the first part of an address, or `null`. */
export const codeAt = (part: string, codes: string[]): string | null =>
  codes.find((code) => partOf(code, codes) === part) ?? null
