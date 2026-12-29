import type {
  DraftBlock,
  DraftContent,
  DraftItem,
  EntryTranslation,
  FieldValue,
  TranslatedFields,
  TranslatedText,
  Translations,
} from "../../definitions"
import { isItems, mapItems } from "../../definitions/items"
import {
  itemsOf,
  withItems,
  type EditedBlock,
  type EditedItem,
  type EditedValues,
} from "./blocks"
import { isSame } from "./is-same"

/**
 * A draft on the screen, where a block and an item of a list have a key also
 * before they have an id. No type that has lists of its own has an editor yet.
 */
export type EditedContent = Omit<DraftContent, "fields" | "blocks"> & {
  fields: Record<string, FieldValue>
  blocks: EditedBlock[]
}

/**
 * What can be changed, by the path that the server's errors have: `title`,
 * `slug`, `sales_channel_ids`, `fields.<name>`, and what `translationPath` gives:
 * the translations of a title and of a field, and a language's own `slug` and
 * `is_enabled`. What is in a block has the block's key in its path, and not its
 * id, and so has what is in an item of a list. A list as a whole has a path too,
 * but that is only read here: `changeBlocks` of the store adds and moves items. A
 * translation is `null` when it is missing, and so is a field that the draft does
 * not have. The server fills that in when its definition has it. The languages of a
 * block have the path that `blockLocalesPath` gives, and are `null` for all.
 */
export type DraftParts = Record<
  string,
  EditedValues[string] | string[] | TranslatedText | null
>

const FIELD = "fields."
const BLOCK = "blocks."

export const blockFieldPath = (key: string, name: string) =>
  `${BLOCK}${key}.${FIELD}${name}`

const LOCALES = "locales"

/** Of the languages that a block is limited to. */
export const blockLocalesPath = (key: string) => `${BLOCK}${key}.${LOCALES}`

/** `list` is the path of the list. */
export const itemFieldPath = (list: string, key: string, name: string) =>
  `${list}.${key}.${FIELD}${name}`

/** Of a whole block, or of an item in the list with the path. No part has these. */
export const blockPath = (key: string) => BLOCK + key
export const itemPath = (list: string, key: string) => `${list}.${key}`

/** What such a path names. `undefined` for the path of a part. */
export function wholeAt(
  path: string
): { block: string; item?: { list: string; key: string } } | undefined {
  const [, block, list, key] =
    /^blocks\.([^.]+)(?:\.fields\.([^.]+)\.([^.]+))?$/.exec(path) ?? []
  return block === undefined
    ? undefined
    : { block, ...(list !== undefined && { item: { list, key } }) }
}

/** Of a block of a type that there is no longer, as the server's error has it. */
export const blockTypePath = (key: string) => `${BLOCK}${key}.type`

/**
 * Where the form shows what is left in a field that has no control for it. No part
 * has this path. `original` is the path that the field has, or had.
 */
export function leftoverPath(original: string): string {
  const { owner, name } = read(original)
  return `${owner}leftovers.${name}`
}

/** Of the block that what has the path is in, if it is in one. */
export const keyOfBlockAt = (path: string): string | undefined =>
  read(path).key

/** Whether what has the path is in the block. */
export const isInBlock = (path: string, key: string) =>
  path.startsWith(`${BLOCK}${key}.`)

/** The language of a translation, by its path. `undefined` for an original. */
export const localeOf = (path: string): string | undefined => read(path).locale

/** The path of the original of a translation. */
export function originalPath(path: string): string {
  const { owner, name, isField } = read(path)
  return owner + (isField ? FIELD + name : name)
}

/**
 * The path of a text's translation, from that of its original. Also of a
 * language's own `slug` and `is_enabled`.
 */
export function translationPath(original: string, locale: string): string {
  const { owner, name } = read(original)
  return owner === ""
    ? `translations.${locale}.${original}`
    : `${owner}translations.${locale}.${name}`
}

type Part = {
  /** The start of the path: `""`, or up to the block or the item that it is in. */
  owner: string
  /** Of the block that it is in. */
  key?: string
  /** The item that it is in, by its key, and the name of its list. */
  item?: { list: string; key: string }
  /** For a translation. */
  locale?: string
  name: string
  /** Not so for what every entry has, such as its title. */
  isField: boolean
}

function read(path: string): Part {
  const [, key, inBlock = path] = /^blocks\.([^.]+)\.(.+)$/.exec(path) ?? []
  const [, list, itemKey, inOwner = inBlock] =
    (key !== undefined && IN_ITEM.exec(inBlock)) || []
  const [, locale, own = inOwner] =
    /^translations\.([^.]+)\.(.+)$/.exec(inOwner) ?? []
  const place = {
    owner: path.slice(0, path.length - inOwner.length),
    key,
    ...(list !== undefined && { item: { list, key: itemKey } }),
  }
  return own.startsWith(FIELD)
    ? { ...place, locale, name: own.slice(FIELD.length), isField: true }
    : // All that is translated in a block is a field, so its path does not say so.
      {
        ...place,
        locale,
        name: own,
        isField: key !== undefined && locale !== undefined,
      }
}

/** In a block: the name of a list, the item, and what is in that. */
const IN_ITEM = /^fields\.([^.]+)\.([^.]+)\.(.+)$/

/**
 * The server names a block and an item by its id, or by its position when it has
 * none or one that is refused. A path that is not in a block stays as it is.
 */
export function ownPath(path: string, sent: EditedBlock[]): string {
  const found = findNamed(path, BLOCK, sent)
  if (!found) {
    return path
  }
  const [block, inBlock] = found
  const start = `${BLOCK}${block.key}.`
  for (const list of Object.keys(block.fields)) {
    const inList = `${FIELD}${list}.`
    const [item, inItem] =
      findNamed(inBlock, inList, itemsOf(block, list)) ?? []
    if (item) {
      return `${start}${inList}${item.key}.${inItem}`
    }
  }
  return start + inBlock
}

/** The one that follows `start` in the path, and what is after it. */
function findNamed<Thing extends { id?: string }>(
  path: string,
  start: string,
  things: Thing[]
): [thing: Thing, rest: string] | undefined {
  const at = (name: string | number) => `${start}${name}.`
  const byId = things.find(
    ({ id }) => id !== undefined && path.startsWith(at(id))
  )
  const index = things.findIndex((_, index) => path.startsWith(at(index)))
  const thing = byId ?? things[index]
  return thing && [thing, path.slice(at(byId?.id ?? index).length)]
}

const blockOf = ({ blocks }: EditedContent, key: string) =>
  blocks.find((block) => block.key === key)

/** The block or the item that the part is in. */
function ownerOf(
  content: EditedContent,
  { key = "", item }: Part
): EditedBlock | EditedItem | undefined {
  const block = blockOf(content, key)
  return item
    ? itemsOf(block, item.list).find(({ key }) => key === item.key)
    : block
}

/** As the server has a language that is not in the draft. */
const NEW_LANGUAGE: EntryTranslation = {
  is_enabled: true,
  slug: "",
  fields: {},
}

const languageOf = ({ translations }: EditedContent, locale: string) =>
  translations[locale] ?? NEW_LANGUAGE

/** What a language has that is no translation of a text. */
const isOfLanguage = ({ name, isField }: Part): boolean =>
  !isField && (name === "slug" || name === "is_enabled")

/** Where the entry is, at the path of an address: an empty one is the original's. */
export const addressAt = (content: EditedContent, path: string): string =>
  String(partOf(content, path)) || content.slug

export function partOf(
  content: EditedContent,
  path: string
): DraftParts[string] {
  const part = read(path)
  const { key, locale, name, isField } = part
  if (locale !== undefined) {
    return isOfLanguage(part)
      ? languageOf(content, locale)[name as "slug" | "is_enabled"]
      : (translationOf(content, path) ?? null)
  }
  if (!isField && key !== undefined) {
    return name === LOCALES ? (blockOf(content, key)?.locales ?? null) : null
  }
  if (!isField) {
    return content[name as "title" | "slug" | "sales_channel_ids"]
  }
  // A field is missing when it is newer than the draft, or its block is.
  const owner = key === undefined ? content : ownerOf(content, part)
  return owner?.fields[name] ?? null
}

/** The translation at a path of `translationPath`, if there is one. */
export function translationOf(
  content: EditedContent,
  path: string
): TranslatedText | undefined {
  const part = read(path)
  const { key, locale = "", name, isField } = part
  let text: TranslatedText | undefined
  if (key !== undefined) {
    text = ownerOf(content, part)?.translations[locale]?.[name]
  } else if (isField) {
    text = content.translations[locale]?.fields[name]
  } else if (name === "title") {
    text = content.translations[locale]?.title
  }
  return (
    text && {
      // In one order, so that two that are the same also look the same.
      value: text.value,
      original: text.original,
      ...(text.replaces !== undefined && { replaces: text.replaces }),
    }
  )
}

export const partsOf = (content: EditedContent, paths: string[]): DraftParts =>
  Object.fromEntries(paths.map((path) => [path, partOf(content, path)]))

export const withParts = (
  content: EditedContent,
  parts: DraftParts
): EditedContent =>
  Object.entries(parts).reduce(
    (changed, [path, value]) => withPart(changed, path, value),
    content
  )

function withPart(
  content: EditedContent,
  path: string,
  value: DraftParts[string]
): EditedContent {
  const part = read(path)
  const { key, locale, name, isField } = part
  if (locale !== undefined && isOfLanguage(part)) {
    return isSame(partOf(content, path), value)
      ? // Or a language would be added for nothing.
        content
      : {
          ...content,
          translations: withLanguage(content.translations, locale, {
            ...languageOf(content, locale),
            [name]: value,
          }),
        }
  }
  if (locale !== undefined) {
    return withTranslation(content, path, value as TranslatedText | null)
  }
  if (!isField && key !== undefined) {
    return name === LOCALES
      ? {
          ...content,
          blocks: content.blocks.map((block) =>
            block.key === key
              ? { ...block, locales: value as EditedBlock["locales"] }
              : block
          ),
        }
      : content
  }
  if (!isField) {
    return { ...content, [name]: value }
  }
  const withField = <Owner extends { fields: EditedValues }>(
    owner: Owner
  ): Owner => {
    const { [name]: _before, ...others } = owner.fields
    return {
      ...owner,
      fields:
        value === null
          ? // Not kept as empty: the server refuses a field that it does not know.
            others
          : { ...owner.fields, [name]: value as FieldValue },
    }
  }
  return key === undefined
    ? withField(content)
    : withOwner(content, part, withField)
}

/** With the block or the item changed that the part is in. */
function withOwner(
  content: EditedContent,
  { key, item }: Part,
  change: <Owner extends EditedBlock | EditedItem>(owner: Owner) => Owner
): EditedContent {
  const changeOne = <Thing extends EditedBlock | EditedItem>(
    things: Thing[],
    key: string | undefined,
    change: (thing: Thing) => Thing
  ) => things.map((thing) => (thing.key === key ? change(thing) : thing))
  return {
    ...content,
    blocks: changeOne(content.blocks, key, (block) =>
      item
        ? withItems(
            block,
            item.list,
            changeOne(itemsOf(block, item.list), item.key, change)
          )
        : change(block)
    ),
  }
}

function withTranslation(
  content: EditedContent,
  path: string,
  text: TranslatedText | null
): EditedContent {
  const part = read(path)
  const { key, locale = "", name, isField } = part
  if (!text && !translationOf(content, path)) {
    // Or a language would be added for nothing.
    return content
  }
  if (key !== undefined) {
    return withOwner(content, part, (owner) => ({
      ...owner,
      translations: withLanguage(
        owner.translations,
        locale,
        withText(owner.translations[locale] ?? {}, name, text)
      ),
    }))
  }
  const { title, ...own } = languageOf(content, locale)
  const changed = isField
    ? { ...own, ...(title && { title }), fields: withText(own.fields, name, text) }
    : { ...own, ...(text && { title: text }) }
  return {
    ...content,
    translations: withLanguage(content.translations, locale, changed),
  }
}

/** A block as visitors see it in a language: the original where nothing else is. */
export const withTranslatedTexts = (
  block: EditedBlock,
  locale: string
): EditedBlock =>
  mapItems(withOwnTexts(block, locale), (item) => withOwnTexts(item, locale))

const withOwnTexts = <Owner extends DraftBlock | DraftItem>(
  owner: Owner,
  locale: string
): Owner => ({
  ...owner,
  fields: {
    ...owner.fields,
    ...Object.fromEntries(
      Object.entries(owner.translations[locale] ?? {})
        .filter(([, { value }]) => value.trim() !== "")
        .map(([name, { value }]) => [name, value])
    ),
  },
})

const withLanguage = <Translation>(
  translations: Translations<Translation>,
  locale: string,
  translation: Translation
): Translations<Translation> => ({ ...translations, [locale]: translation })

function withText(
  texts: TranslatedFields,
  name: string,
  text: TranslatedText | null
): TranslatedFields {
  const { [name]: _before, ...others } = texts
  return text ? { ...others, [name]: text } : others
}

/**
 * Where `content` has another value, also in an item of a list, and where it has
 * lost a field: one that was taken out, or that an undo takes back to when the
 * draft did not have it yet. The server fills in one that its definition has.
 */
export function differingValues(
  content: EditedContent,
  other: EditedContent
): string[] {
  const paths = [
    "title",
    "slug",
    "sales_channel_ids",
    ...Object.keys({ ...content.fields, ...other.fields }).map(
      (name) => FIELD + name
    ),
    ...translatedPaths(content.translations, other.translations, (own) => [
      "slug",
      "is_enabled",
      ...(own.title ? ["title"] : []),
      ...Object.keys(own.fields).map((name) => FIELD + name),
    ]),
    ...pathsInAll(content.blocks, other.blocks, BLOCK),
  ]
  return paths.filter((path) =>
    path === "sales_channel_ids"
      ? !hasSameChannels(content, other)
      : !isSame(partOf(content, path), partOf(other, path))
  )
}

/**
 * Whatever their order is: one that is ticked again comes last. All of them,
 * which is `null`, are not the same as none.
 */
export function hasSameChannels(
  { sales_channel_ids: ids }: Pick<EditedContent, "sales_channel_ids">,
  { sales_channel_ids: others }: Pick<EditedContent, "sales_channel_ids">
): boolean {
  return isSame(ids && [...ids].sort(), others && [...others].sort())
}

/** Of what is in these blocks or items, except in those that are the very same. */
function pathsInAll(
  things: (EditedBlock | EditedItem)[],
  others: (EditedBlock | EditedItem)[],
  start: string
): string[] {
  const known = new Map(others.map((other) => [other.key, other]))
  return things.flatMap((thing) => {
    const { key, fields, translations } = thing
    const before = known.get(key)
    if (thing === before) {
      return []
    }
    const own = `${start}${key}.`
    const names = Object.keys({ ...fields, ...before?.fields })
    return [
      // An item has none of its own.
      ...(LOCALES in thing ? [own + LOCALES] : []),
      ...names.flatMap((name) => {
        const value = fields[name]
        const path = own + FIELD + name
        // Chosen products that were all taken out look like a list too.
        const isList = isItems(value)
        return [
          // A list that had another kind of value before is another one itself.
          ...(isList && isItems(before?.fields[name] ?? []) ? [] : [path]),
          ...(isList
            ? pathsInAll(value, itemsOf(before, name), `${path}.`)
            : []),
        ]
      }),
      ...translatedPaths(
        translations,
        before?.translations ?? {},
        Object.keys
      ).map((path) => own + path),
    ]
  })
}

/** Of what either one has: one of them can have lost a translation. */
function translatedPaths<Translation>(
  one: Translations<Translation>,
  other: Translations<Translation>,
  pathsIn: (translation: Translation) => string[]
): string[] {
  if (one === other) {
    return []
  }
  const paths = [one, other].flatMap((translations) =>
    Object.entries(translations).flatMap(([locale, translation]) =>
      pathsIn(translation).map((path) => `translations.${locale}.${path}`)
    )
  )
  return [...new Set(paths)]
}

const keysOf = (things: { key: string }[]) => things.map(({ key }) => key)

/** The lists of the blocks that both have, where the items or their order differ. */
const differingLists = (
  { blocks }: EditedContent,
  other: EditedContent
): string[] =>
  blocks.flatMap((block) => {
    const before = blockOf(other, block.key)
    return before === undefined || before === block
      ? []
      : Object.keys(block.fields)
          .filter(
            (list) =>
              !isSame(
                keysOf(itemsOf(block, list)),
                keysOf(itemsOf(before, list))
              )
          )
          .map((list) => blockFieldPath(block.key, list))
  })

/** Also whether a block or an item was added, moved or removed. */
export const differingPaths = (
  content: EditedContent,
  other: EditedContent
): string[] => [
  ...differingValues(content, other),
  ...differingLists(content, other),
  // The path of the order of the blocks, and of which there are.
  ...(isSame(keysOf(content.blocks), keysOf(other.blocks)) ? [] : ["blocks"]),
]
