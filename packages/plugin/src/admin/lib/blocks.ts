import type { DefinitionDescription, DraftBlock } from "../../definitions"
import { isRecord } from "../../definitions/is-record"
import { withoutIds } from "../../definitions/items"
import { withoutReplaces } from "../../definitions/replaces"
import { emptyFields } from "./definitions"

/**
 * A block on the screen. A new one gets its id only from the save that stores
 * it, so the screen knows every block by a key that never changes.
 */
export type EditedBlock = DraftBlock & { key: string }

let lastKey = 0

/** With the key that is given, or else a new one. */
export const withKey = (block: DraftBlock, key?: string): EditedBlock => ({
  ...block,
  key: key ?? `b${++lastKey}`,
})

export const newBlock = (definition: DefinitionDescription): EditedBlock =>
  withKey({
    type: definition.type,
    locales: null,
    fields: emptyFields(definition),
    translations: {},
  })

/** Without the ids, which are the original's. */
export const copyOf = ({ key: _key, ...block }: EditedBlock): EditedBlock =>
  withKey(withoutReplaces({ blocks: [withoutIds(block)] }).blocks[0])

/** The same list with the block one place up (-1) or down (1), if it can be. */
export function moved(
  blocks: EditedBlock[],
  key: string,
  by: -1 | 1
): EditedBlock[] {
  const from = blocks.findIndex((block) => block.key === key)
  const to = from + by
  if (from < 0 || to < 0 || to >= blocks.length) {
    return blocks
  }
  const result = [...blocks]
  result[from] = blocks[to]
  result[to] = blocks[from]
  return result
}

/**
 * Whether anything would be lost with it, also what the editor does not show. A
 * choice that is as in a new block is nothing.
 */
export function hasContent(
  { fields, translations }: DraftBlock,
  /** Missing for a type that the plugin does not know. */
  definition: DefinitionDescription | undefined
): boolean {
  const empty = definition ? emptyFields(definition) : {}
  return (
    Object.entries(fields).some(([name, value]) => {
      if (Array.isArray(value)) {
        return value.length > 0
      }
      return typeof value === "string"
        ? value.trim() !== (empty[name] ?? "")
        : value
    }) ||
    Object.values(translations).some((texts) => Object.keys(texts).length > 0)
  )
}

const MAX_SUMMARY_LENGTH = 100

/** The first text of a block, to know it by, or `""`. */
export function summaryOf(
  definition: DefinitionDescription | undefined,
  { fields }: DraftBlock
): string {
  for (const { name, kind } of definition?.fields ?? []) {
    const value = String(fields[name] ?? "")
    let text = ""
    if (kind === "text" || kind === "textarea") {
      text = value
    } else if (kind === "rich_text") {
      text = firstRichText(value)
    }
    text = text.replace(/\s+/g, " ").trim()
    if (text !== "") {
      return text.length > MAX_SUMMARY_LENGTH
        ? `${text.slice(0, MAX_SUMMARY_LENGTH).trimEnd()}…`
        : text
    }
  }
  return ""
}

/** The text of the first paragraph or heading that has any. */
function firstRichText(json: string): string {
  if (json === "") {
    return ""
  }
  const find = (node: unknown): string => {
    const content =
      isRecord(node) && Array.isArray(node.content) ? node.content : []
    const own = content
      .map((child) =>
        isRecord(child) && typeof child.text === "string" ? child.text : " "
      )
      .join("")
    if (own.trim() !== "") {
      return own
    }
    for (const child of content) {
      const text = find(child)
      if (text !== "") {
        return text
      }
    }
    return ""
  }
  try {
    return find(JSON.parse(json))
  } catch {
    // The server stores no such text, and a summary is not worth an error.
    return ""
  }
}
