/**
 * Whether PostgreSQL can store the text: it refuses NUL in `text` and `jsonb`,
 * and half of a surrogate pair in `jsonb`.
 */
export function isStorableText(text: string): boolean {
  return !/[\u0000\p{Surrogate}]/u.test(text)
}
