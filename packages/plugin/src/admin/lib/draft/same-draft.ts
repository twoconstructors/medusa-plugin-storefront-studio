import type { BlockValues, DraftContent } from "../../../definitions"
import { isRecord } from "../../../definitions/is-record"
import { isItems } from "../../../definitions/items"

/**
 * Whether a stored draft is the one that was sent, for when the answer to a save
 * was lost. The server gives a new block and a new item of a list its id, takes
 * the spaces off a link, empties a text of only spaces and fills in a field that
 * was missing, and its database does not keep the order of the keys. A choice or a
 * number that was missing is only known by its definition: `withEveryField` first.
 */
export const isSameDraft = (
  stored: DraftContent,
  sent: DraftContent
): boolean =>
  isAlike(
    {
      ...stored,
      fields: withoutNewItemIds(stored.fields, sent.fields),
      blocks: withoutNewIds(stored.blocks, sent.blocks).map((block, index) => ({
        ...block,
        fields: withoutNewItemIds(
          block.fields,
          sent.blocks[index]?.fields ?? {}
        ),
      })),
    },
    sent
  )

/** Without an id where none was sent. */
const withoutNewIds = <Thing extends { id?: string }>(
  stored: Thing[],
  sent: Thing[]
): Thing[] =>
  stored.map((thing, index) => ({
    ...thing,
    id: sent[index]?.id === undefined ? undefined : thing.id,
  }))

const withoutNewItemIds = (
  stored: BlockValues,
  sent: BlockValues
): BlockValues =>
  Object.fromEntries(
    Object.entries(stored).flatMap(([name, value]) => {
      const sentValue = sent[name] ?? []
      if (!isItems(value) || !isItems(sentValue)) {
        return [[name, value]]
      }
      // An empty one can have been missing.
      return value.length === 0 && sentValue.length === 0 && !sent[name]
        ? []
        : [[name, withoutNewIds(value, sentValue)]]
    })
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
