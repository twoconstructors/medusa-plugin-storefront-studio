import type { DraftContent } from "../../definitions"
import { isRecord } from "../../definitions/is-record"

/**
 * Whether a stored draft is the one that was sent, for when the answer to a save
 * was lost. The server gives a new block its id, takes the spaces off a link,
 * empties a text of only spaces and fills in a field that was missing, and its
 * database does not keep the order of the keys.
 */
export const isSameDraft = (
  stored: DraftContent,
  sent: DraftContent
): boolean =>
  isAlike(
    {
      ...stored,
      blocks: stored.blocks.map(({ id, ...block }, index) => ({
        ...block,
        id: sent.blocks[index]?.id === undefined ? undefined : id,
      })),
    },
    sent
  )

function isAlike(one: unknown, other: unknown): boolean {
  if (Array.isArray(one) && Array.isArray(other)) {
    return (
      one.length === other.length &&
      one.every((item, index) => isAlike(item, other[index]))
    )
  }
  if (isRecord(one) && isRecord(other)) {
    return [...new Set([...Object.keys(one), ...Object.keys(other)])].every(
      (key) => isAlike(one[key], other[key])
    )
  }
  return plain(one) === plain(other)
}

/** Every empty value as the same one: a switch that is off is empty too. */
const plain = (value: unknown): unknown =>
  typeof value === "string" ? value.trim() : (value ?? "") || ""
