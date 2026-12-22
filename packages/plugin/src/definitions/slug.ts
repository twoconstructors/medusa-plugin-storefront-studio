const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/

/** Well under the 2,704 bytes that fit in a PostgreSQL index entry. */
export const MAX_SLUG_LENGTH = 255

/** Letters that Unicode does not split into a base letter and an accent. */
const LETTERS: Record<string, string> = {
  æ: "ae",
  ð: "d",
  đ: "d",
  ħ: "h",
  ı: "i",
  ł: "l",
  ø: "o",
  œ: "oe",
  ß: "ss",
  þ: "th",
}

/** The only limit on a slug's form: the database stores plain text. */
export function isValidSlug(slug: string): boolean {
  return slug.length <= MAX_SLUG_LENGTH && SLUG.test(slug)
}

/**
 * A slug made from a title, or `""` when the title has no letter or digit that
 * can be converted, such as one in Chinese.
 */
export function suggestSlug(title: string): string {
  return title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f'’]/g, "")
    .replace(/[^a-z0-9]/g, (character) => LETTERS[character] ?? "-")
    .replace(/-+/g, "-")
    .replace(/^-/, "")
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-$/, "")
}
