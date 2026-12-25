// Without Medusa's framework, because the admin uses this too.
import type { StoredContent } from "./content"
import type { DefinitionDescription } from "./describe"
import type { FieldKind, FieldValue } from "./fields"
import { ORIGINAL } from "./locales"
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

type Described = Pick<DefinitionDescription, "type" | "fields">

/** Links and images can be translated too, but they do not count. */
const TEXT_KINDS: readonly FieldKind[] = ["text", "textarea", "rich_text"]

/**
 * What a translation of a text needs. `undefined` when the original is empty:
 * there is nothing to translate.
 */
export function textState(
  original: FieldValue | undefined,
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
 * The texts of a draft in a language: its title, and the texts of its type and
 * of the blocks that are shown there. `null` stands for a language that the
 * draft does not name.
 */
export function countTexts(
  { title, fields, translations = {}, blocks }: StoredContent,
  locale: string | null,
  { type, blockTypes }: TextDefinitions
): TextCounts {
  const counts: TextCounts = { total: 0, missing: 0, outdated: 0 }
  const add = (state: ReturnType<typeof textState>) => {
    if (state !== undefined) {
      counts.total += 1
      if (state !== "ready") {
        counts[state] += 1
      }
    }
  }
  const addFields = (
    // Missing for a type that there is no longer: nobody can translate it.
    definition: Described | undefined,
    originals: Record<string, FieldValue>,
    translated: TranslatedFields = {}
  ) => {
    for (const { name, kind, translatable } of definition?.fields ?? []) {
      if (translatable && TEXT_KINDS.includes(kind)) {
        add(textState(originals[name], translated[name]))
      }
    }
  }

  const translation = locale === null ? undefined : translations[locale]
  add(textState(title, translation?.title))
  addFields(type, fields, translation?.fields)
  for (const block of blocks) {
    if (
      block.locales === null ||
      (locale !== null && block.locales.includes(locale))
    ) {
      addFields(
        blockTypes.find((blockType) => blockType.type === block.type),
        block.fields,
        locale === null ? undefined : block.translations?.[locale]
      )
    }
  }
  return counts
}

/**
 * The counts for each language that the draft names, in its translations or as
 * one of a block's languages, and then for all others together.
 */
export function countByLanguage(
  content: StoredContent,
  definitions: TextDefinitions
): LanguageCounts[] {
  const { translations = {}, blocks } = content
  const named = new Set([
    ...Object.keys(translations),
    ...blocks.flatMap((block) => [
      ...Object.keys(block.translations ?? {}),
      ...(block.locales ?? []),
    ]),
  ])
  named.delete(ORIGINAL)
  return [...[...named].sort(), null].map((locale) => ({
    locale,
    is_enabled:
      locale === null || (translations[locale]?.is_enabled ?? true),
    ...countTexts(content, locale, definitions),
  }))
}
