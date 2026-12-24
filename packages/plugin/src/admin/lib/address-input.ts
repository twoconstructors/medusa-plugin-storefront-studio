/** An address as its field shows it. The slash is not part of what is stored. */
export const asAddress = (slug: string): string => (slug === "" ? "" : `/${slug}`)

/**
 * What someone made of the field's text, with the cursor where `caret` is. What
 * is typed before the slash belongs to the address too, at its start. The cursor
 * that it gives is for the text that is shown then.
 */
export function readAddress(
  text: string,
  caret: number,
  /** Before the change. */
  slug: string
): { slug: string; caret: number } {
  const shown = asAddress(slug)
  const added = text.length - shown.length
  if (shown !== "" && added > 0 && caret === added && text.endsWith(shown)) {
    const start = text.slice(0, added).replace(/^\//, "")
    return { slug: start + slug, caret: start.length + 1 }
  }
  return text.startsWith("/")
    ? { slug: text.slice(1), caret }
    : { slug: text, caret: caret + 1 }
}
