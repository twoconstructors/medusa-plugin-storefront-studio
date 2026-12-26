import type {
  DefinitionDescription,
  DraftBlock,
  DraftItem,
  FieldValue,
} from "../../definitions"
import { isRecord } from "../../definitions/is-record"
import { isItems, mapItems, withoutIds } from "../../definitions/items"
import { withoutReplaces } from "../../definitions/replaces"
import { emptyFields, itemDefinition } from "./definitions"
import { misfitOf } from "./misfits"

/**
 * A block on the screen. A new one gets its id only from the save that stores
 * it, so the screen knows every block by a key that never changes. So it does the
 * items of its lists, and no two of all these have the same key.
 */
export type EditedBlock = Omit<DraftBlock, "fields"> & {
  key: string
  fields: EditedValues
}

export type EditedValues = Record<string, FieldValue | EditedItem[]>

export type EditedItem = DraftItem & { key: string }

let lastKey = 0
const newKey = () => `b${++lastKey}`

/**
 * With new keys, or with those of `known`, which is the same block with the same
 * items in the same order.
 */
export const withKey = (
  { fields, ...block }: DraftBlock,
  known?: EditedBlock
): EditedBlock => ({
  ...block,
  key: known?.key ?? newKey(),
  fields: mapValues(fields, (value, list) =>
    isItems(value)
      ? value.map((item, index) => ({
          ...item,
          key: itemsOf(known, list)[index]?.key ?? newKey(),
        }))
      : value
  ),
})

/** As the server has it. */
export const withoutKeys = ({
  key: _key,
  ...block
}: EditedBlock): DraftBlock =>
  mapItems<Omit<EditedBlock, "key">, EditedItem>(
    block,
    ({ key: _itemKey, ...item }) => item
  )

const mapValues = <From, To>(
  values: Record<string, From>,
  map: (value: From, name: string) => To
): Record<string, To> =>
  Object.fromEntries(
    Object.entries(values).map(([name, value]) => [name, map(value, name)])
  )

export const withNewKey = (item: DraftItem): EditedItem => ({
  ...item,
  key: newKey(),
})

/** The items of a list. None when the field is newer than the draft. */
export function itemsOf(
  block: Pick<EditedBlock, "fields"> | undefined,
  list: string
): EditedItem[] {
  const items = block?.fields[list]
  return isItems(items) ? items : []
}

/** The item with the key, in whichever list of the block it is. */
export const itemIn = (
  block: EditedBlock | undefined,
  key: string
): EditedItem | undefined =>
  Object.keys(block?.fields ?? {})
    .flatMap((list) => itemsOf(block, list))
    .find((item) => item.key === key)

/** The block with the items of one of its lists changed. */
export const withItems = (
  block: EditedBlock,
  list: string,
  items: EditedItem[]
): EditedBlock => ({ ...block, fields: { ...block.fields, [list]: items } })

/** Of the definition of an item, as `itemDefinition` gives it. */
export const newItem = (definition: DefinitionDescription): EditedItem => ({
  key: newKey(),
  // An item has no list.
  fields: emptyFields(definition) as DraftItem["fields"],
  translations: {},
})

export const newBlock = (definition: DefinitionDescription): EditedBlock =>
  withKey({
    type: definition.type,
    locales: null,
    fields: emptyFields(definition),
    translations: {},
  })

/**
 * Without the ids, which are the original's, and without what the definition does
 * not allow any more: the server keeps that only where it is stored.
 */
export function copyOf(
  block: EditedBlock,
  definition: DefinitionDescription
): EditedBlock {
  const { key: _key, ...allowed } = withAllowed(block, definition)
  const lists = new Map(
    definition.fields.map((field) => [field.name, itemDefinition(definition, field)])
  )
  return withKey(
    withoutReplaces({
      blocks: [
        withoutIds(
          mapItems<Omit<EditedBlock, "key">, EditedItem>(allowed, (item, list) =>
            withAllowed(item, lists.get(list) ?? definition)
          )
        ),
      ],
    }).blocks[0]
  )
}

/** Without the fields that are gone, and without a value that does not fit. */
function withAllowed<Owner extends EditedBlock | EditedItem>(
  owner: Owner,
  { fields }: DefinitionDescription
): Owner {
  const has = (name: string, value: unknown, isTranslation = false) => {
    const field = fields.find((field) => field.name === name)
    return (
      field !== undefined &&
      (!isTranslation || field.translatable) &&
      !misfitOf(field, value)
    )
  }
  return {
    ...owner,
    // The server fills in what is missing.
    fields: Object.fromEntries(
      Object.entries(owner.fields).filter(([name, value]) => has(name, value))
    ),
    translations: Object.fromEntries(
      Object.entries(owner.translations).map(([locale, texts]) => [
        locale,
        Object.fromEntries(
          Object.entries(texts).filter(([name, { value }]) =>
            has(name, value, true)
          )
        ),
      ])
    ),
  }
}

/**
 * The same blocks, or items of a list, with one of them one place up (-1) or down
 * (1), if it can be.
 */
export function moved<Thing extends { key: string }>(
  things: Thing[],
  key: string,
  by: -1 | 1
): Thing[] {
  const from = things.findIndex((thing) => thing.key === key)
  const to = from + by
  if (from < 0 || to < 0 || to >= things.length) {
    return things
  }
  const result = [...things]
  result[from] = things[to]
  result[to] = things[from]
  return result
}

/**
 * Whether anything would be lost with a block or an item, also what the editor
 * does not show. A choice or a number that is as in a new one is nothing.
 */
export function hasContent(
  { fields, translations }: Pick<DraftBlock, "fields" | "translations">,
  /** Missing for a type that the plugin does not know. */
  definition: DefinitionDescription | undefined
): boolean {
  const empty = definition ? emptyFields(definition) : {}
  return (
    Object.entries(fields).some(([name, value]) => {
      if (Array.isArray(value)) {
        return value.length > 0
      }
      return typeof value === "boolean"
        ? value
        : String(value).trim() !== String(empty[name] ?? "")
    }) ||
    Object.values(translations).some((texts) => Object.keys(texts).length > 0)
  )
}

const MAX_SUMMARY_LENGTH = 100

/** The first text of a block, to know it by, or `""`. It can be one of an item. */
export function summaryOf(
  definition: DefinitionDescription | undefined,
  { fields }: Pick<DraftBlock, "fields">
): string {
  for (const field of definition?.fields ?? []) {
    const { name, kind } = field
    const content = fields[name] ?? ""
    if (definition && isItems(content)) {
      const titles = content.map((item) =>
        titleOf(itemDefinition(definition, field), item)
      )
      const title = titles.find((title) => title !== "")
      if (title !== undefined) {
        return title
      }
      continue
    }
    // One of another kind is from before the definition changed, and is no text.
    const value = typeof content === "string" ? content : ""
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

const TEXT_KINDS = ["text", "textarea", "rich_text"]

/**
 * What the first field for a text has, to know an item by, or `""`. Not that of a
 * later one: an answer is not a question.
 */
export const titleOf = (
  definition: DefinitionDescription,
  item: Pick<DraftItem, "fields">
): string =>
  summaryOf(
    {
      ...definition,
      fields: definition.fields
        .filter(({ kind }) => TEXT_KINDS.includes(kind))
        .slice(0, 1),
    },
    item
  )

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
