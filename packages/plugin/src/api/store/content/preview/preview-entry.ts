import {
  blockTypes,
  type TranslatedFields,
} from "../../../../definitions"
import type { PreviewVersion } from "../../../../modules/storefront-studio/entries"
import { toLiveRows } from "../../../../modules/storefront-studio/live"
import type { StoreLanguages } from "../../../utils/store-languages"
import {
  contentTypeOf,
  withBlocks,
  type WholeStoreEntry,
} from "../entries/store-entry"

/** Stands for the id of the row with the type's own fields. Never returned. */
const TYPE_ROW_ID = "type_row"

/**
 * A version as the Store API would return it if it were live, with its own
 * translations in place of Medusa's. A language that is off for the entry is
 * shown: its editor needs to see it.
 */
export function toPreviewEntry(
  { id, type, published_at, is_homepage, content }: PreviewVersion,
  languages: StoreLanguages
): WholeStoreEntry<string | null> {
  const { locale } = languages
  const { title, slug, translations } = content
  // An old version can have a block of a type that is gone.
  const blocks = content.blocks.filter((block) => blockTypes.has(block.type))
  const rows = toLiveRows(
    { id, type },
    { ...content, blocks },
    { [contentTypeOf(type).model]: [{ id: TYPE_ROW_ID }] }
  )
  const texts = new Map<string, Record<string, unknown>>()
  if (locale !== null) {
    const translation = translations[locale]
    texts.set(id, { title: translation?.title?.value })
    texts.set(TYPE_ROW_ID, valuesOf(translation?.fields))
    for (const block of blocks) {
      texts.set(String(block.id), valuesOf(block.translations[locale]))
    }
  }
  return withBlocks(
    { id, type, title, slug, published_at, is_homepage, locale, rows },
    languages,
    texts
  )
}

function valuesOf(fields: TranslatedFields = {}): Record<string, string> {
  return Object.fromEntries(
    Object.entries(fields).map(([name, { value }]) => [name, value])
  )
}
