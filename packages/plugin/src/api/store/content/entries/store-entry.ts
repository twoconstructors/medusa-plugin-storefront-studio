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
export type StoreEntry<PublishedAt = string> = {
  id: string
  type: string
  /** The language of the answer. `null` for the original. */
  locale: string | null
  title: string
  slug: string
  /** Where the entry is live: the original first, then the other languages. */
  alternates: Alternate[]
  published_at: PublishedAt
  is_homepage: boolean
  fields: StoreFields
}

export type WholeStoreEntry<PublishedAt = string> = StoreEntry<PublishedAt> & {
  blocks: StoreBlock[]
}

/** The answer with a list of entries. */
export type StoreEntryList = {
  entries: StoreEntry[]
  count: number
  offset: number
  limit: number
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
): Promise<WholeStoreEntry> {
  return withBlocks(entry, languages, await liveTextsOf(scope, [entry]))
}

/** The same for an entry whose texts are known, such as that of a preview. */
export function withBlocks<PublishedAt>(
  entry: LiveEntry<PublishedAt>,
  languages: StoreLanguages,
  texts: LiveTexts
): WholeStoreEntry<PublishedAt> {
  return {
    ...toStoreEntry(entry, languages, texts),
    blocks: toStoreBlocks(entry, texts),
  }
}

function toStoreEntry<PublishedAt>(
  entry: LiveEntry<PublishedAt>,
  { others, original }: StoreLanguages,
  texts: LiveTexts
): StoreEntry<PublishedAt> {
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
  { locale, rows }: Pick<LiveEntry, "locale" | "rows">,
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
