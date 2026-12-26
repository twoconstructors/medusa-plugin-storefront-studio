import type {
  BlockValues,
  DraftContent,
  EntryTranslation,
  TranslatedFields,
  TranslatedText,
  Translations,
} from "../../definitions"
import type { EditedBlock } from "./blocks"

/** A draft on the screen, where a block has a key also before it has an id. */
export type EditedContent = Omit<DraftContent, "blocks"> & {
  blocks: EditedBlock[]
}

/**
 * What can be changed, by the path that the server's errors have: `title`,
 * `slug`, `sales_channel_ids`, `fields.<name>`, and what `translationPath` gives:
 * the translations of a title and of a field, and a language's own `slug` and
 * `is_enabled`. What is in a block has the block's key in its path, and not its
 * id. A list is one part, with all of its items. A translation is `null` when it
 * is missing.
 */
export type DraftParts = Record<
  string,
  BlockValues[string] | string[] | TranslatedText | null
>

const FIELD = "fields."
const BLOCK = "blocks."

export const blockFieldPath = (key: string, name: string) =>
  `${BLOCK}${key}.${FIELD}${name}`

/** The language of a translation, by its path. `undefined` for an original. */
export const localeOf = (path: string): string | undefined => read(path).locale

/** The path of the original of a translation. */
export function originalPath(path: string): string {
  const { key, name, isField } = read(path)
  const own = isField ? FIELD + name : name
  return key === undefined ? own : `${BLOCK}${key}.${own}`
}

/**
 * The path of a text's translation, from that of its original. Also of a
 * language's own `slug` and `is_enabled`.
 */
export function translationPath(original: string, locale: string): string {
  const { key, name } = read(original)
  return key === undefined
    ? `translations.${locale}.${original}`
    : `${BLOCK}${key}.translations.${locale}.${name}`
}

type Part = {
  /** Of the block that it is in. */
  key?: string
  /** For a translation. */
  locale?: string
  name: string
  /** Not so for what every entry has, such as its title. */
  isField: boolean
}

function read(path: string): Part {
  const [, key, inOwner = path] = /^blocks\.([^.]+)\.(.+)$/.exec(path) ?? []
  const [, locale, own = inOwner] =
    /^translations\.([^.]+)\.(.+)$/.exec(inOwner) ?? []
  return own.startsWith(FIELD)
    ? { key, locale, name: own.slice(FIELD.length), isField: true }
    : // All that is translated in a block is a field, so its path does not say so.
      {
        key,
        locale,
        name: own,
        isField: key !== undefined && locale !== undefined,
      }
}

/**
 * The server names a block by its id, or by its position when it has none. A path
 * that is not in a block stays as it is.
 */
export function ownPath(path: string, sent: EditedBlock[]): string {
  for (const [index, { id, key }] of sent.entries()) {
    const start = `${BLOCK}${id ?? index}.`
    if (path.startsWith(start)) {
      return `${BLOCK}${key}.${path.slice(start.length)}`
    }
  }
  return path
}

const blockOf = ({ blocks }: EditedContent, key: string) =>
  blocks.find((block) => block.key === key)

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
  if (!isField) {
    return content[name as "title" | "slug" | "sales_channel_ids"]
  }
  // A field is missing when it is newer than the draft, or its block is.
  const owner = key === undefined ? content : blockOf(content, key)
  return owner?.fields[name] ?? null
}

/** The translation at a path of `translationPath`, if there is one. */
export function translationOf(
  content: EditedContent,
  path: string
): TranslatedText | undefined {
  const { key, locale = "", name, isField } = read(path)
  let text: TranslatedText | undefined
  if (key !== undefined) {
    text = blockOf(content, key)?.translations[locale]?.[name]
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
  if (!isField) {
    return { ...content, [name]: value }
  }
  const withField = <Owner extends { fields: BlockValues }>(
    owner: Owner
  ): Owner => ({
    ...owner,
    fields: { ...owner.fields, [name]: value as BlockValues[string] },
  })
  return key === undefined
    ? withField(content)
    : withBlock(content, key, withField)
}

const withBlock = (
  content: EditedContent,
  key: string,
  change: (block: EditedBlock) => EditedBlock
): EditedContent => ({
  ...content,
  blocks: content.blocks.map((block) =>
    block.key === key ? change(block) : block
  ),
})

function withTranslation(
  content: EditedContent,
  path: string,
  text: TranslatedText | null
): EditedContent {
  const { key, locale = "", name, isField } = read(path)
  if (!text && !translationOf(content, path)) {
    // Or a language would be added for nothing.
    return content
  }
  if (key !== undefined) {
    return withBlock(content, key, (block) => ({
      ...block,
      translations: withLanguage(
        block.translations,
        locale,
        withText(block.translations[locale] ?? {}, name, text)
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
): EditedBlock => ({
  ...block,
  fields: {
    ...block.fields,
    ...Object.fromEntries(
      Object.entries(block.translations[locale] ?? {})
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

/** Where `content` has another value. It has every field that `other` has. */
export function differingValues(
  content: EditedContent,
  other: EditedContent
): string[] {
  const others = new Map(other.blocks.map((block) => [block.key, block]))
  const paths = [
    "title",
    "slug",
    "sales_channel_ids",
    ...Object.keys(content.fields).map((name) => FIELD + name),
    ...translatedPaths(content.translations, other.translations, (own) => [
      "slug",
      "is_enabled",
      ...(own.title ? ["title"] : []),
      ...Object.keys(own.fields).map((name) => FIELD + name),
    ]),
    ...content.blocks.flatMap((block) => {
      const before = others.get(block.key)
      return block === before
        ? []
        : [
            ...Object.keys(block.fields).map((name) => FIELD + name),
            ...translatedPaths(
              block.translations,
              before?.translations ?? {},
              Object.keys
            ),
          ].map((path) => `${BLOCK}${block.key}.${path}`)
    }),
  ]
  return paths.filter(
    (path) => !isSame(partOf(content, path), partOf(other, path))
  )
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

const keysOf = ({ blocks }: EditedContent) => blocks.map(({ key }) => key)

/** Also whether a block was added, moved or removed. */
export const differingPaths = (
  content: EditedContent,
  other: EditedContent
): string[] => [
  ...differingValues(content, other),
  // The path of the order of the blocks, and of which there are.
  ...(isSame(keysOf(content), keysOf(other)) ? [] : ["blocks"]),
]

export const isSame = (one: unknown, other: unknown) =>
  JSON.stringify(one) === JSON.stringify(other)
