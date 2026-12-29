// Without Medusa's framework, because the admin uses this too.
import type { BlockValues, StoredContent } from "./content"
import type { DefinitionDescription, FieldDescription } from "./describe"
import type { FieldKind } from "./fields"
import { listsIn } from "./items"
import { MAX_LOCALES, ORIGINAL } from "./locales"
import type { TranslatedFields, TranslatedText } from "./translations"

export type TextCounts = {
  total: number
  /** Without a translation. */
  missing: number
  /** Translated from another wording than the current one. */
  outdated: number
}

export type LanguageCounts = TextCounts & {
  /** `null` for every language that the draft does not name. */
  locale: string | null
  /** Whether the entry is on in the language. */
  is_enabled: boolean
}

/** What says which fields of an entry and its blocks are texts. */
export type TextDefinitions = {
  type: Described | undefined
  blockTypes: readonly Described[]
}

type Described = Pick<DefinitionDescription, "type" | "fields" | "is_addressed">

/** Links and images can be translated too, but they do not count. */
const TEXT_KINDS: readonly FieldKind[] = ["text", "textarea", "rich_text"]

/**
 * What a translation of a text needs. `undefined` when the original is empty:
 * there is nothing to translate.
 */
export function textState(
  original: BlockValues[string] | undefined,
  translation: TranslatedText | undefined
): "ready" | "missing" | "outdated" | undefined {
  if (typeof original !== "string" || original.trim() === "") {
    return undefined
  }
  // Stored only to remove a text in Medusa. See `TranslatedText`.
  if (!translation || translation.value.trim() === "") {
    return "missing"
  }
  return translation.original === original ? "ready" : "outdated"
}

/**
 * The texts of a draft in each of these languages: its title, and the texts of
 * its type and of the blocks that are shown there, with those of the items in
 * their lists. `null` stands for a language that the draft does not name. Goes
 * through the draft once, however many languages there are.
 */
export function countTexts<Locale extends string | null>(
  { title, fields, translations = {}, blocks }: StoredContent,
  locales: readonly Locale[],
  { type, blockTypes }: TextDefinitions
): (TextCounts & { locale: Locale })[] {
  const counts = new Map<string | null, TextCounts & { locale: Locale }>(
    locales.map((locale) => [
      locale,
      { locale, total: 0, missing: 0, outdated: 0 },
    ])
  )
  /** The texts that are shown in every language. */
  let everywhere = 0

  /** Counts them as missing first, and then takes off what is translated. */
  const add = (
    names: string[],
    originals: BlockValues,
    translated: [locale: string, texts: TranslatedFields][],
    shownIn: string[] | null = null
  ) => {
    const filled = names.filter(
      (name) => textState(originals[name], undefined) !== undefined
    )
    const shown = shownIn && new Set(shownIn)
    if (shown === null) {
      everywhere += filled.length
    } else {
      for (const locale of shown) {
        const its = counts.get(locale)
        if (its) {
          its.total += filled.length
          its.missing += filled.length
        }
      }
    }
    for (const [locale, texts] of translated) {
      const its = counts.get(locale)
      if (!its || (shown && !shown.has(locale))) {
        continue
      }
      for (const name of filled) {
        const state = textState(originals[name], texts[name])
        if (state !== "missing") {
          its.missing -= 1
        }
        if (state === "outdated") {
          its.outdated += 1
        }
      }
    }
  }

  const byLocale = Object.entries(translations)
  add(
    // Without an address, it is only a name for editors, or empty.
    type?.is_addressed === false ? [] : ["title"],
    { title },
    byLocale.flatMap(([locale, own]) =>
      own.title ? [[locale, { title: own.title }]] : []
    )
  )
  /** Of what an entry or a block has in its lists. */
  const addItems = (
    owner: Pick<StoredContent, "fields">,
    namesByList: Map<string, string[]> | undefined,
    shownIn: string[] | null
  ) => {
    for (const [list, items] of listsIn(owner)) {
      for (const item of items) {
        add(
          namesByList?.get(list) ?? [],
          item.fields,
          Object.entries(item.translations),
          shownIn
        )
      }
    }
  }
  add(
    textNames(type?.fields),
    fields,
    byLocale.map(([locale, own]) => [locale, own.fields])
  )
  addItems({ fields }, textNamesByList(type?.fields), null)
  const blockTexts = new Map(
    blockTypes.map(({ type, fields }) => [
      type,
      { own: textNames(fields), inLists: textNamesByList(fields) },
    ])
  )
  for (const block of blocks) {
    const texts = blockTexts.get(block.type)
    add(
      texts?.own ?? [],
      block.fields,
      Object.entries(block.translations ?? {}),
      block.locales
    )
    addItems(block, texts?.inLists, block.locales)
  }
  return [...counts.values()].map((its) => ({
    ...its,
    total: its.total + everywhere,
    missing: its.missing + everywhere,
  }))
}

/** None for a type that there is no longer: nobody can translate it. */
function textNames(fields: FieldDescription[] = []): string[] {
  return fields.flatMap(({ name, kind, translatable }) =>
    translatable && TEXT_KINDS.includes(kind) ? [name] : []
  )
}

/** The texts of an item, by the name of its list. */
const textNamesByList = (
  fields: FieldDescription[] = []
): Map<string, string[]> =>
  new Map(
    fields.flatMap((field): [string, string[]][] =>
      field.kind === "list" ? [[field.name, textNames(field.fields)]] : []
    )
  )

/**
 * The counts for each language that the draft names, in its translations or as
 * one of a block's languages, and then for all others together. At most
 * `MAX_LOCALES` languages have their own, those of the entry's translations
 * first; the rest count as not named.
 */
export function countByLanguage(
  content: StoredContent,
  definitions: TextDefinitions
): LanguageCounts[] {
  const { translations = {} } = content
  const named = [...namedLocales(content)].sort()
  return countTexts(content, [...named, null], definitions).map((counts) => ({
    ...counts,
    is_enabled:
      counts.locale === null ||
      (translations[counts.locale]?.is_enabled ?? true),
  }))
}

function namedLocales({ fields, translations = {}, blocks }: StoredContent) {
  const named = new Set(Object.keys(translations))
  const inItems = (owner: Pick<StoredContent, "fields">) =>
    listsIn(owner).flatMap(([, items]) =>
      items.map((item) => Object.keys(item.translations))
    )
  /** Goes on only as far as there is room for more. */
  function* others() {
    yield* inItems({ fields })
    for (const block of blocks) {
      yield Object.keys(block.translations ?? {})
      yield block.locales ?? []
      yield* inItems(block)
    }
  }
  for (const locales of others()) {
    for (const locale of locales) {
      if (named.size >= MAX_LOCALES) {
        return named
      }
      if (locale !== ORIGINAL) {
        named.add(locale)
      }
    }
  }
  return named
}
