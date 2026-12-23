import type { MedusaStoreRequest } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import {
  blockTypes,
  contentTypes,
  ORIGINAL,
  toStoreFields,
  toStoreTitle,
  type Definition,
  type StoreFieldValue,
} from "../../../../definitions"
import {
  addressIn,
  isLiveIn,
  toAddresses,
  type LiveEntry,
} from "../../../../modules/storefront-studio/live"
import {
  liveTextsOf,
  type LiveTexts,
  type StoreLanguages,
} from "../../../utils/store-languages"

type Scope = MedusaStoreRequest["scope"]

type StoreFields = Record<string, StoreFieldValue>

export type StoreBlock = { id: string; type: string; fields: StoreFields }

/** An address of the entry. The original's `locale` can be `null`. */
export type Alternate = { locale: string | null; slug: string }

/** An entry as a list has it. A single one has its `blocks` as well. */
export type StoreEntry = {
  id: string
  type: string
  /** The language of the answer. `null` for the original. */
  locale: string | null
  title: string
  slug: string
  /** Where the entry is live: the original first, then the other languages. */
  alternates: Alternate[]
  published_at: string
  is_homepage: boolean
  fields: StoreFields
}

/** The entries as a list has them, each in its language. */
export async function toStoreEntries(
  scope: Scope,
  entries: LiveEntry[],
  languages: StoreLanguages
): Promise<StoreEntry[]> {
  const texts = await liveTextsOf(scope, entries)
  return entries.map((entry) => toStoreEntry(entry, languages, texts))
}

/** One entry with its blocks, in its language. */
export async function toWholeStoreEntry(
  scope: Scope,
  entry: LiveEntry,
  languages: StoreLanguages
): Promise<StoreEntry & { blocks: StoreBlock[] }> {
  const texts = await liveTextsOf(scope, [entry])
  return {
    ...toStoreEntry(entry, languages, texts),
    blocks: toStoreBlocks(entry, texts),
  }
}

function toStoreEntry(
  entry: LiveEntry,
  { others, original }: StoreLanguages,
  texts: LiveTexts
): StoreEntry {
  const { id, title, published_at, is_homepage, locale, rows } = entry
  const type = contentTypeOf(entry.type)
  const row = rows[type.model]?.[0] ?? {}
  const addresses = toAddresses(entry)
  const slugIn = (code: string) => addressIn(addresses, code) ?? entry.slug
  return {
    id,
    type: type.type,
    locale,
    title: toStoreTitle(title, texts.get(id)?.title),
    slug: locale === null ? entry.slug : slugIn(locale),
    alternates: [
      { locale: original, slug: entry.slug },
      ...others
        .filter((code) => isLiveIn(rows, code))
        .map((code) => ({ locale: code, slug: slugIn(code) })),
    ],
    published_at,
    is_homepage,
    fields: toStoreFields(type, row, texts.get(String(row.id))),
  }
}

/**
 * The blocks in their order on the page, without those that are limited to other
 * languages.
 */
function toStoreBlocks(
  { locale, rows }: LiveEntry,
  texts: LiveTexts
): StoreBlock[] {
  return [...blockTypes.values()]
    .flatMap((definition) =>
      (rows[definition.model] ?? [])
        .filter(
          ({ locales }) =>
            locales === null ||
            (Array.isArray(locales) && locales.includes(locale ?? ORIGINAL))
        )
        .map((row) => {
          const id = String(row.id)
          return {
            rank: Number(row.rank),
            block: {
              id,
              type: definition.type,
              fields: toStoreFields(definition, row, texts.get(id)),
            },
          }
        })
    )
    .sort((a, b) => a.rank - b.rank)
    .map(({ block }) => block)
}

export function contentTypeOf(type: string): Definition {
  const definition = contentTypes.get(type)
  if (!definition) {
    throw notLive()
  }
  return definition
}

/** One answer for all cases, so that nobody can tell that a draft exists. */
export function notLive(): MedusaError {
  return new MedusaError(
    MedusaError.Types.NOT_FOUND,
    "There is no published content at this address."
  )
}
