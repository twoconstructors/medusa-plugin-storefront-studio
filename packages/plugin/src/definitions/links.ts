import { isStorableText } from "./storable-text"

// Browsers drop tabs and newlines inside an address and read "\" as "/", so
// "/\host" and "/<tab>/host" would leave the site.
const UNSAFE_CHARACTERS = /[\u0000-\u001f\u007f\\]/

export type TargetKind = "page" | "product" | "collection" | "category"

/** What a link can name instead of an address. */
export type LinkTarget = {
  kind: TargetKind
  /** Of the entry for a page, and of Medusa's record for the others. */
  id: string
}

/** As long as `MAX_ID_LENGTH`. */
const TARGET = /^(page|product|collection|category):(\S{1,100})$/

/**
 * What a stored link names, such as `page:sfentry_01…`. `undefined` for one with
 * an address of its own.
 */
export function parseTarget(link: unknown): LinkTarget | undefined {
  const [, kind, id] =
    typeof link === "string" ? (TARGET.exec(link.trim()) ?? []) : []
  return kind && id && isStorableText(id)
    ? { kind: kind as TargetKind, id }
    : undefined
}

/** The link of a field: to a target, or one with an address. */
export function parseFieldLink(input: string): string | null {
  return parseTarget(input) ? input.trim() : parseLink(input)
}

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
