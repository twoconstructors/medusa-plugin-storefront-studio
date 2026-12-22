import { isStorableText } from "./storable-text"

// Browsers drop tabs and newlines inside an address and read "\" as "/", so
// "/\host" and "/<tab>/host" would leave the site.
const UNSAFE_CHARACTERS = /[\u0000-\u001f\u007f\\]/

/**
 * Returns the link as it is stored, or `null` when it is not one of the
 * accepted forms: `http(s)://`, a path with one leading `/`, `mailto:`, `tel:`.
 */
export function parseLink(input: string): string | null {
  const link = input.trim()

  if (UNSAFE_CHARACTERS.test(link) || !isStorableText(link)) {
    return null
  }
  if (/^\/(?!\/)/.test(link) || /^(mailto|tel):\S/i.test(link)) {
    return link
  }
  return /^https?:\/\/[^/]/i.test(link) && URL.canParse(link) ? link : null
}
