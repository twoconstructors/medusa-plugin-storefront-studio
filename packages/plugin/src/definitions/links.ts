import { isStorableText } from "./storable-text"

// Browsers drop tabs and newlines inside an address and read "\" as "/", so
// "/\host" and "/<tab>/host" would leave the site.
const UNSAFE_CHARACTERS = /[\u0000-\u001f\u007f\\]/

/**
 * One of the kinds of Medusa's records, or a content type whose entries have addresses, such as `page`. A
 * stored link can have the name of a type that is gone.
 */
export type TargetKind = string

/** What a link can name instead of an address. */
export type LinkTarget = {
  kind: TargetKind
  /** Of Medusa's record for the kinds that it has, and of the entry for a type. */
  id: string
}

/** As long as `MAX_ID_LENGTH`. */
const TARGET = /^(page|product|collection|category):(\S{1,100})$/

/**
 * An entry of any type. What is after the colon tells it from an address, so that
 * nobody needs the store's types to read a link. `mailto:` can have such a text too.
 */
const ENTRY = /^(?!(?:https?|mailto|tel):)([a-z][a-z0-9_]*):(sfentry_\S{1,92})$/

/**
 * What a stored link names, such as `page:sfentry_01…`. `undefined` for one with
 * an address of its own.
 */
export function parseTarget(link: unknown): LinkTarget | undefined {
  const text = typeof link === "string" ? link.trim() : ""
  const [, kind, id] = TARGET.exec(text) ?? ENTRY.exec(text) ?? []
  return kind && id && isStorableText(id) ? { kind, id } : undefined
}

/** The link to an entry of a content type, as `parseTarget` reads it. */
export const entryLink = (type: string, id: string): string => `${type}:${id}`

/**
 * What a storefront is asked for with an address that someone copied from a browser:
 * the part after the domain, without what is after a `#`. Any other text stays as it is.
 */
export function withoutDomain(text: string): string {
  const [, rest] = /^https?:\/\/[^/?#\\]+([^#]*)/i.exec(text.trim()) ?? []
  return rest === undefined ? text : rest.startsWith("/") ? rest : `/${rest}`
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
