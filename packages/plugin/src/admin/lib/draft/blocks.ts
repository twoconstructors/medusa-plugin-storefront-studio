import type {
  BlockValues,
  DefinitionDescription,
  DraftBlock,
  DraftItem,
  FieldDescription,
  FieldValue,
} from "../../../definitions"
import { isRecord } from "../../../definitions/is-record"
import {
  isItems,
  listsIn,
  mapItems,
  withoutIds,
} from "../../../definitions/items"
import { withoutReplaces } from "../../../definitions/replaces"
import { emptyFields, itemDefinition } from "../texts/definitions"
import { isSame } from "./is-same"
import { misfitOf } from "./misfits"
import { toText } from "./to-text"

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
 * What can have lists: a block, or the entry itself with the fields of its type. Its
 * items are known by a key in both.
 */
export type ListOwner = { fields: EditedValues }

/** An entry's own fields and its blocks, which is where all of its items are. */
type WithThings = ListOwner & { blocks: EditedBlock[] }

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
  fields: withItemKeys(fields, known),
})

/** The same for the items of a block, or for those of the entry itself. */
export const withItemKeys = (
  fields: BlockValues,
  known?: ListOwner
): EditedValues =>
  mapValues(fields, (value, list) =>
    isItems(value)
      ? value.map((item, index) => ({
          ...item,
          key: itemsOf(known, list)[index]?.key ?? newKey(),
        }))
      : value
  )

/** As the server has it. */
export const withoutKeys = ({
  key: _key,
  ...block
}: EditedBlock): DraftBlock => withoutItemKeys(block)

export const withoutItemKeys = <Owner extends ListOwner>(owner: Owner): Owner =>
  mapItems<Owner, EditedItem>(owner, ({ key: _key, ...item }) => item)

const itemsInLists = (owner: ListOwner): EditedItem[] =>
  listsIn(owner).flatMap(([, items]) => items)

/** The ids of all blocks and items that have one, by their keys. */
export const idsByKey = (content: WithThings): [key: string, id: string][] =>
  [
    ...itemsInLists(content),
    ...content.blocks.flatMap((block) => [block, ...itemsInLists(block)]),
  ].flatMap(({ key, id }) => (id === undefined ? [] : [[key, id]]))

/** The codes of all languages that it has a text in, or anything else. */
export const localesIn = (
  content: WithThings & { translations: Record<string, unknown> }
): string[] => [
  ...new Set(
    [
      content,
      ...itemsInLists(content),
      ...content.blocks.flatMap((block) => [block, ...itemsInLists(block)]),
    ].flatMap(({ translations }) => Object.keys(translations))
  ),
]

/** The content with all blocks and all items in it changed. */
export const mapThings = <Content extends WithThings>(
  content: Content,
  map: <Thing extends EditedBlock | EditedItem>(thing: Thing) => Thing
): Content => ({
  ...mapItems<Content, EditedItem>(content, map),
  blocks: content.blocks.map((block) =>
    mapItems<EditedBlock, EditedItem>(map(block), map)
  ),
})

/** With the ids that are known for the keys of its blocks and items. */
export const withIds = <Content extends WithThings>(
  content: Content,
  ids: ReadonlyMap<string, string>
): Content =>
  mapThings(content, (thing) => {
    const id = ids.get(thing.key) ?? thing.id
    return id === thing.id ? thing : { ...thing, id }
  })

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
  owner: ListOwner | undefined,
  list: string
): EditedItem[] {
  const items = owner?.fields[list]
  return isItems(items) ? items : []
}

/** The item with the key, in whichever list of the block or the entry it is. */
export const itemIn = (
  owner: ListOwner | undefined,
  key: string
): EditedItem | undefined =>
  owner && itemsInLists(owner).find((item) => item.key === key)

/** The block or the entry with the items of one of its lists changed. */
export const withItems = <Owner extends ListOwner>(
  owner: Owner,
  list: string,
  items: EditedItem[]
): Owner => ({ ...owner, fields: { ...owner.fields, [list]: items } })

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
  definition: DefinitionDescription,
  /** The same block as it is stored. Missing for one that is not yet. */
  stored: EditedBlock | undefined
): EditedBlock {
  const { key: _key, ...allowed } = withAllowed(block, definition, stored)
  const lists = new Map(
    definition.fields.map((field) => [field.name, itemDefinition(definition, field)])
  )
  return withKey(
    withoutReplaces({
      fields: {},
      blocks: [
        withoutIds(
          mapItems<Omit<EditedBlock, "key">, EditedItem>(allowed, (item, list) =>
            withAllowed(
              item,
              lists.get(list) ?? definition,
              itemsOf(stored, list).find(({ key }) => key === item.key)
            )
          )
        ),
      ],
    }).blocks[0]!
  )
}

/**
 * Without the fields that are gone, and without a stored value that does not fit.
 * One that was only typed stays, and its field says what is wrong with it.
 */
function withAllowed<Owner extends EditedBlock | EditedItem>(
  owner: Owner,
  definition: DefinitionDescription,
  stored: EditedBlock | EditedItem | undefined
): Owner {
  const empty = emptyFields(definition)
  const fieldOf = (name: string) =>
    definition.fields.find((field) => field.name === name)
  const isLeftOver = (field: FieldDescription, value: unknown, was: unknown) =>
    misfitOf(field, value) !== undefined && isSame(value, was)
  return {
    ...owner,
    fields: Object.fromEntries(
      Object.entries(owner.fields).flatMap(([name, value]) => {
        const field = fieldOf(name)
        if (!field) {
          return []
        }
        // The server would fill in what is missing. The draft would then not be
        // the one that was sent, which counts when the answer is lost.
        return isLeftOver(field, value, stored?.fields[name])
          ? [[name, empty[name]]]
          : [[name, value]]
      })
    ),
    translations: Object.fromEntries(
      Object.entries(owner.translations).map(([locale, texts]) => [
        locale,
        Object.fromEntries(
          Object.entries(texts).flatMap(([name, text]) => {
            const field = fieldOf(name)
            const was = stored?.translations[locale]?.[name]?.value
            if (!field?.translatable || isLeftOver(field, text.value, was)) {
              return []
            }
            // It can be from before the original was replaced by one that fits.
            const original = misfitOf(field, text.original) ? "" : text.original
            return [[name, { ...text, original }]]
          })
        ),
      ])
    ),
  }
}

/**
 * The same blocks, or items of a list, with one of them some places down, or up
 * when `by` is negative, if there are as many.
 */
export function moved<Thing extends { key: string }>(
  things: Thing[],
  key: string,
  by: number
): Thing[] {
  const from = things.findIndex((thing) => thing.key === key)
  const to = from + by
  if (by === 0 || from < 0 || to < 0 || to >= things.length) {
    return things
  }
  const result = [...things]
  result.splice(to, 0, ...result.splice(from, 1))
  return result
}

/**
 * The block or the item with the key. When that is gone, the one that has taken its
 * place, or the last one. `undefined` when there is none.
 */
export function keyNear(
  key: string,
  before: { key: string }[],
  after: { key: string }[]
): string | undefined {
  const index = before.findIndex((thing) => thing.key === key)
  return (
    after.find((thing) => thing.key === key) ??
    after[index] ??
    after.at(-1)
  )?.key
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
        : toText(value).trim() !== toText(empty[name])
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

/** Whether an item has a field for a text, to know it by. */
export const hasTitle = ({ fields }: DefinitionDescription): boolean =>
  fields.some(({ kind }) => TEXT_KINDS.includes(kind))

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
