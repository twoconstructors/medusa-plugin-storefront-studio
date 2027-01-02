import type { MedusaStoreRequest } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import {
  blockTypesOf,
  contentTypes,
  listsOf,
  pickRecordIds,
  storeImageIds,
  storeLinks,
  toStoreFields,
  toStoreText,
  type ContentTypeDefinition,
  type Definition,
  type ListRows,
  type RecordIds,
  type StoreFieldValue,
  type StoreImages,
  type StoreSources,
} from "../../../../definitions"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../../../modules/storefront-studio"
import {
  addressIn,
  byRank,
  isLiveIn,
  isShownIn,
  ownRow,
  productsIn,
  toAddresses,
  type LiveEntry,
  type LiveRow,
} from "../../../../modules/storefront-studio/domain/live"
import { targetsOf } from "../../../utils/link-targets"
import {
  liveTextsOf,
  localeOf,
  textsIn,
  type LiveTexts,
  type StoreLanguages,
} from "../../../utils/store-languages"

type Scope = MedusaStoreRequest["scope"]

type StoreFields = Record<string, StoreFieldValue>

export type StoreBlock = { id: string; type: string; fields: StoreFields }

/** An address of the entry. The original's `locale` can be `null`. */
export type Alternate = { locale: string | null; slug: string }

/** An entry as a list has it. A single one has its `blocks` as well. */
export type StoreEntry<PublishedAt = string> = RecordIds & {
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

/**
 * The entries as a list has them, each in its language. The channels are those of
 * the request, which decide where a link can lead.
 */
export async function toStoreEntries(
  scope: Scope,
  entries: LiveEntry[],
  languages: StoreLanguages,
  channelIds: string[]
): Promise<StoreEntry[]> {
  const texts = await liveTextsOf(scope, entries)
  const sources = await sourcesOf(scope, entries, languages, texts, channelIds)
  return entries.map((entry) => toStoreEntry(entry, languages, texts, sources))
}

/** One entry with its blocks, in its language. */
export async function toWholeStoreEntry(
  scope: Scope,
  entry: LiveEntry,
  languages: StoreLanguages,
  channelIds: string[]
): Promise<WholeStoreEntry> {
  const texts = await liveTextsOf(scope, [entry])
  return await withBlocks(scope, entry, languages, texts, channelIds)
}

/** The same for an entry whose texts are known, such as that of a preview. */
export async function withBlocks<PublishedAt>(
  scope: Scope,
  entry: LiveEntry<PublishedAt>,
  languages: StoreLanguages,
  texts: LiveTexts,
  channelIds: string[]
): Promise<WholeStoreEntry<PublishedAt>> {
  const sources = await sourcesOf(scope, [entry], languages, texts, channelIds)
  return {
    ...toStoreEntry(entry, languages, texts, sources),
    blocks: shownBlocks(entry).map(({ definition, row, lists }) => {
      const id = String(row.id)
      return {
        id,
        type: definition.type,
        fields: toStoreFields(
          definition,
          row,
          sources,
          texts.get(id),
          translatedLists(lists, texts)
        ),
      }
    }),
  }
}

/**
 * What the entries of one answer name: images, and the targets of links. Read
 * after the texts, because a translation can name others.
 */
async function sourcesOf(
  scope: Scope,
  entries: Pick<LiveEntry, "type" | "locale" | "rows">[],
  { locale }: StoreLanguages,
  texts: LiveTexts,
  channelIds: string[]
): Promise<StoreSources> {
  const shown = entries
    .flatMap((entry) => [ownFields(entry), ...shownBlocks(entry)])
    .map(
      ({ definition, row, lists }) =>
        [
          definition,
          row,
          texts.get(String(row.id)),
          translatedLists(lists, texts),
        ] as const
    )
  return {
    images: await imagesOf(
      scope,
      shown.flatMap((content) => storeImageIds(...content)),
      localeOf(entries)
    ),
    targets: await targetsOf(
      scope,
      shown.flatMap((content) => storeLinks(...content)),
      channelIds,
      locale,
      localeOf(entries)
    ),
  }
}

/**
 * These images by id. The alt text is in the language of the answer, or else in
 * the original.
 */
async function imagesOf(
  scope: Scope,
  ids: string[],
  locale: string | null
): Promise<StoreImages> {
  if (ids.length === 0) {
    return new Map()
  }
  const images = await scope
    .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
    .listStoreImages([...new Set(ids)])
  const altTexts = await textsIn(
    scope,
    locale,
    images.map(({ id }) => id)
  )
  return new Map(
    images.map(({ id, url, alt, width, height }) => [
      id,
      { url, alt: toStoreText(alt, altTexts.get(id)?.alt), width, height },
    ])
  )
}

function toStoreEntry<PublishedAt>(
  entry: LiveEntry<PublishedAt>,
  { others, original }: StoreLanguages,
  texts: LiveTexts,
  sources: StoreSources
): StoreEntry<PublishedAt> {
  const { id, title, published_at, is_homepage, locale, rows } = entry
  const { definition: type, row, lists } = ownFields(entry)
  const addresses = toAddresses(entry)
  const slugIn = (code: string) => addressIn(addresses, code) ?? entry.slug
  return {
    id,
    type: type.type,
    ...pickRecordIds(entry),
    locale,
    // Without one of its own, also not what someone gives it in Medusa.
    title: contentTypeOf(type.type).isAddressed
      ? toStoreText(title, texts.get(id)?.title)
      : title,
    slug: locale === null ? entry.slug : slugIn(locale),
    alternates: [
      { locale: original, slug: entry.slug },
      ...others
        .filter((code) => isLiveIn(rows, code))
        .map((code) => ({ locale: code, slug: slugIn(code) })),
    ],
    published_at,
    is_homepage,
    fields: toStoreFields(
      type,
      row,
      sources,
      texts.get(String(row.id)),
      translatedLists(lists, texts)
    ),
  }
}

/** A live row, with the definition that has its fields. */
type DefinedRow = {
  definition: Definition
  row: LiveRow
  /** The rows of the items in their order, by the name of the list. */
  lists: Record<string, LiveRow[]>
}

function translatedLists(
  lists: DefinedRow["lists"],
  texts: LiveTexts
): ListRows {
  return Object.fromEntries(
    Object.entries(lists).map(([name, rows]) => [
      name,
      rows.map((row) => ({ row, translations: texts.get(String(row.id)) })),
    ])
  )
}

/** The type's own fields of an entry, and the items of its own lists. */
export function ownFields({
  type,
  rows,
}: Pick<LiveEntry, "type" | "rows">): DefinedRow {
  const definition = contentTypeOf(type)
  const withProducts = productsIn(rows)
  return {
    definition,
    row: withProducts(definition, ownRow(definition, rows)),
    lists: Object.fromEntries(
      listsOf(definition).map(([name, list]) => [
        name,
        [...(rows[list.model] ?? [])]
          .sort(byRank)
          .map((row) => withProducts(list, row)),
      ])
    ),
  }
}

/**
 * The blocks in their order on the page, without those that are limited to other
 * languages, each with its items. None for an entry of a list, and for one of a type
 * that has no blocks any more.
 */
function shownBlocks({
  type,
  locale,
  rows,
}: Pick<LiveEntry, "type" | "locale" | "rows">): DefinedRow[] {
  const withProducts = productsIn(rows)
  return [...blockTypesOf(type).values()]
    .flatMap((definition) => {
      const lists = listsOf(definition).map(
        ([name, list]) =>
          [
            name,
            itemsByBlock(
              rows[list.model]?.map((row) => withProducts(list, row))
            ),
          ] as const
      )
      return (rows[definition.model] ?? [])
        .filter((row) => isShownIn(row, locale))
        .map((row) => ({
          definition,
          row: withProducts(definition, row),
          lists: Object.fromEntries(
            lists.map(([name, items]) => [name, items.get(row.id) ?? []])
          ),
        }))
    })
    .sort((a, b) => byRank(a.row, b.row))
}

/** The items of one list in their order, by the id of the block they are in. */
function itemsByBlock(rows: LiveRow[] = []): Map<unknown, LiveRow[]> {
  const items = new Map<unknown, LiveRow[]>()
  for (const row of [...rows].sort(byRank)) {
    items.set(row.block_id, [...(items.get(row.block_id) ?? []), row])
  }
  return items
}

/**
 * For the routes that find entries by their type and address. A type without
 * addresses has a route of its own.
 */
export function addressedTypeOf(type: string): Definition {
  const definition = contentTypeOf(type)
  if (!definition.isAddressed) {
    throw notLive()
  }
  return definition
}

export function contentTypeOf(type: string): ContentTypeDefinition {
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
