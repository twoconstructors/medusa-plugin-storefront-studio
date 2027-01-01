/** One or more parts, with a slash between them. */
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)*$/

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
 * The slug for a copy of an entry, beside it: `about` gives `about-copy`, then
 * `about-copy-2`, and `about/team` gives `about/team-copy`. An entry without a slug gives a copy without one.
 */
export function copySlug(slug: string, taken: ReadonlySet<string>): string {
  if (slug === "") {
    return ""
  }
  const stem = slug.replace(/-copy(-\d+)?$/, "")
  for (let number = 1; ; number++) {
    const suffix = number === 1 ? "-copy" : `-copy-${number}`
    const start = stem
      .slice(0, MAX_SLUG_LENGTH - suffix.length)
      .replace(/[-/]$/, "")
    if (!taken.has(start + suffix)) {
      return start + suffix
    }
  }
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
