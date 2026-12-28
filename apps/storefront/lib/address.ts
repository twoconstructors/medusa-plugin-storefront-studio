/** A parameter in the query can be missing, or there more than once. */
export const textOf = (value: string | string[] | undefined) =>
  typeof value === "string" ? value : ""

/**
 * A part of the address, which Next.js leaves encoded. It answers one that cannot
 * be decoded itself, before any page. `null` for one with a NUL, which PostgreSQL
 * refuses with an error.
 */
export function decodedPart(part: string): string | null {
  const text = decodeURIComponent(part)
  return text.includes("\0") ? null : text
}
