import { isRecordKind } from "../../definitions"
import { isValidSlug } from "../../definitions/slug"
import { parseAddress } from "../../modules/storefront-studio/domain/redirects"

/** What an entry, or a record of Medusa, has as its own in an address. */
export type EntryAddress = { type: string; slug: string }

/**
 * What would be at a path, by the option `paths`: `/blog/care` is that of the post
 * `care`, and of the page `blog/care`. The one whose path says the most is the first.
 * For a kind of Medusa's records, `slug` is the handle.
 */
export function entriesAt(
  path: string,
  paths: Record<string, string>
): EntryAddress[] {
  return Object.entries(paths)
    .map(([type, pattern]) => ({
      type,
      parts: (parseAddress(pattern)?.path ?? "").split(/:(?:slug|handle)/),
    }))
    .sort((a, b) => b.parts.join("").length - a.parts.join("").length)
    .flatMap(({ type, parts }) => {
      const [start, ...others] = parts.map((text) =>
        text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      )
      if (others.length === 0) {
        return []
      }
      const one = isRecordKind(type) ? "[^/]+" : ".+"
      const matcher = new RegExp(`^${start}(${one})${others.join("\\1")}$`)
      const slug = matcher.exec(path)?.[1]
      return slug !== undefined && (isRecordKind(type) || isValidSlug(slug))
        ? [{ type, slug }]
        : []
    })
}
