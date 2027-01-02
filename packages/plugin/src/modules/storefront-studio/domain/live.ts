import {
  generateEntityId,
  MedusaError,
  toSnakeCase,
} from "@medusajs/framework/utils"
import {
  blockTypes,
  blockTypesOf,
  contentTypes,
  idPrefixOf,
  isInUse,
  joinsOf,
  listsIn,
  listsOf,
  ORIGINAL,
  productFieldsOf,
  type BlockValues,
  type Definition,
  type DraftContent,
  type RecordIds,
  type StoredContent,
} from "../../../definitions"
import { recordIdsOf } from "./entries"
import type { OldAddressRow } from "./old-addresses"
import type { ScheduledRow } from "./schedule"
import {
  StorefrontStudioEntryChannel,
  StorefrontStudioEntryLocale,
  StorefrontStudioProductInEntry,
} from "../models"

/** A row of a type's or a block's table. One without an id gets a new one. */
export type LiveRow = { id?: string } & Record<string, unknown>

/** Rows by the name of their model. */
export type LiveRows = Record<string, LiveRow[]>

/** What visitors see of an entry: columns of its own row, and its other rows. */
export type LiveState = {
  title: string
  /** `null` also for a live entry of a type without an address. */
  slug: string | null
  published_at: Date | string | null
  /** If not, `rows` has a row for each channel. */
  all_channels: boolean
  /** The version whose texts Medusa has. See `TextState`. */
  texts_version_id: string | null
  rows: LiveRows
}

/**
 * An entry that is live, with its original texts and address. In a list, `rows`
 * has only its type's own fields, without lists, and its languages.
 */
export type LiveEntry<PublishedAt = string> = RecordIds & {
  id: string
  type: string
  /** `""` for one of a type without a title and an address, and so is `slug`. */
  title: string
  slug: string
  /** Only a preview can have `null`. */
  published_at: PublishedAt
  /** Of the channel that the answer is for, or the default one for several. */
  is_homepage: boolean
  /** The language to show it in. `null` for the original. */
  locale: string | null
  rows: LiveRows
}

/** A live page that a visitor can be sent to. */
export type ReachableEntry = {
  id: string
  type: string
  /** The original's. */
  title: string
  /** In the language. A homepage is at the storefront's own address instead. */
  slug: string
  is_homepage: boolean
  /** The language that it is shown in. `null` for the original. */
  locale: string | null
}

/** An entry that a link names, as it is live, or as its draft is while it is not. */
export type LinkedEntry = {
  id: string
  type: string
  is_live: boolean
  /** Whether it is the homepage of every channel without its own. */
  is_homepage: boolean
  title: string
  slug: string
  /** `null` for all channels. */
  sales_channel_ids: string[] | null
  /** Those that say something of their own. */
  locales: {
    locale: string
    is_enabled: boolean
    /** `""` for the original's. */
    slug: string
    /** Only of a draft. Medusa has those of a live page. */
    title: string
  }[]
}

/** What a publish or an unpublish replaced, so that it can be undone. */
export type PreviousLive = {
  entry_id: string
  /** The `updated_at` of the entry's row, which every later change moves. */
  changed_at: Date | string
  /** The version that a publish added. */
  version_id: string | null
  live: LiveState
  /** What it had as its old addresses. */
  old_addresses: OldAddressRow[]
  /** What was scheduled, which a publish takes away. */
  scheduled?: ScheduledRow | null
  /** The end that a publish gave it. */
  ends_at?: string | null
  /** What a publish changed in the draft, if anything. */
  completed?: {
    /** Of the draft, which keeps it. */
    revision: number
    /** What the draft was before. */
    content: StoredContent
  }
}

/**
 * The original's address and those of the other languages. A language with an
 * empty one, or without a key, has the original's.
 */
export type Addresses = {
  slug: string | null
  translations: Record<string, { slug: string }>
}

/** The address in a language, as an event has it. */
export type LocaleAddress = {
  locale: string
  slug: string
  previous_slug?: string
}

export const NOT_LIVE: LiveState = {
  title: "",
  slug: null,
  published_at: null,
  all_channels: true,
  texts_version_id: null,
  rows: {},
}

const channelModel = StorefrontStudioEntryChannel.name
export const localeModel = StorefrontStudioEntryLocale.name
export const productModel = StorefrontStudioProductInEntry.name

/** What has fields and a live table: a type, a block or a list in one of them. */
type WithTable = Pick<Definition, "model" | "fields">

const withLists = (definition: WithTable): WithTable[] => [
  definition,
  ...listsOf(definition).map(([, list]) => list),
]

/** What a row of a model is called where another one names it. */
const referenceOf = ({ model }: WithTable): string => toSnakeCase(model)

/**
 * Finds the products of live entries that can be read and written now, or only those
 * in the own fields of a type. Those of a block or a type whose definition is gone stay
 * as they are, as its own table does.
 */
export const productFilter = (type?: Definition): { reference: string[] } => ({
  reference: (type
    ? withLists(type)
    : [...contentTypes.values(), ...blockTypes.values()].flatMap(withLists)
  ).map(referenceOf),
})

/** The names of the models of join tables, such as that of a post's categories. */
export const joinModels = (types = [...contentTypes.values()]): string[] =>
  types.flatMap((type) => joinsOf(type).map(([, { model }]) => model))

/**
 * The names of the models with the rows of a live entry: its channels, its
 * languages, the entries and the products that it names, and the fields of its type,
 * its blocks and the items in both. Without a type, those of all types.
 */
export function liveModels(type?: string): string[] {
  const definition = contentTypes.get(type ?? "")
  const types =
    type === undefined
      ? [...contentTypes.values()]
      : definition
        ? [definition]
        : []
  const blocks = type === undefined ? blockTypes : blockTypesOf(type)
  return [
    channelModel,
    localeModel,
    productModel,
    ...joinModels(types),
    ...[...types, ...blocks.values()]
      .flatMap(withLists)
      .map(({ model }) => model),
  ]
}

/**
 * The live rows of checked content. A block and an item of a list have the id that
 * their draft has. The rows of the type's own fields, of a channel, of a language and
 * of an entry or a product that it names keep theirs while they stay.
 */
export function toLiveRows(
  entry: { id: string; type: string },
  content: DraftContent,
  current: LiveRows
): LiveRows {
  const type = definitionOf(contentTypes, entry.type)
  const channelRowIds = new Map(
    current[channelModel]?.map((row) => [row.sales_channel_id, row.id])
  )
  const localeRowIds = new Map(
    current[localeModel]?.map((row) => [row.locale, row.id])
  )
  const rows: LiveRows = {
    [channelModel]: (content.sales_channel_ids ?? []).map(
      (sales_channel_id) => ({
        id: channelRowIds.get(sales_channel_id),
        entry_id: entry.id,
        sales_channel_id,
      })
    ),
    [localeModel]: Object.entries(content.translations).map(
      ([locale, { slug, is_enabled }]) => ({
        id: localeRowIds.get(locale),
        entry_id: entry.id,
        locale,
        slug: slug === "" ? null : slug,
        is_enabled,
      })
    ),
  }
  const joins = joinsOf(type)
  for (const [name, { model, column }] of joins) {
    const ids = new Map(current[model]?.map((row) => [row[column], row.id]))
    const named = content.fields[name]
    rows[model] = (Array.isArray(named) ? named : []).map((id, rank) => ({
      id: ids.get(id),
      entry_id: entry.id,
      [column]: id,
      rank,
    }))
  }
  const products = productRows(entry.id, current[productModel])
  /** The row of a type or a block, and those of the items in its lists. */
  const add = (
    definition: Definition,
    fields: BlockValues,
    columns: LiveRow & { id: string },
    ofItems: LiveRow
  ) => {
    const lists = listsOf(definition)
    const addRow = (model: string, row: LiveRow) => {
      rows[model] ??= []
      rows[model].push(row)
    }
    products.add(definition, fields, columns.id)
    addRow(definition.model, {
      ...without(fields, [
        ...lists.map(([name]) => name),
        ...productFieldsOf(definition),
      ]),
      ...columns,
      entry_id: entry.id,
    })
    const items = Object.fromEntries(listsIn({ fields }))
    for (const [name, list] of lists) {
      items[name]?.forEach((item, rank) => {
        products.add(list, item.fields, String(item.id))
        addRow(list.model, {
          ...without(item.fields, productFieldsOf(list)),
          ...ofItems,
          id: item.id,
          entry_id: entry.id,
          rank,
        })
      })
    }
  }
  add(
    type,
    without(
      content.fields,
      joins.map(([name]) => name)
    ),
    {
      // Known before it is written, because the products in its fields name it.
      id:
        current[type.model]?.[0]?.id ??
        generateEntityId(undefined, idPrefixOf(type.model)),
    },
    {}
  )
  content.blocks.forEach(({ id, type: blockType, locales, fields }, rank) =>
    add(
      definitionOf(blockTypes, blockType),
      fields,
      { id: String(id), rank, locales },
      { block_id: id }
    )
  )
  rows[productModel] = products.all()
  return rows
}

const without = <Value>(
  fields: Record<string, Value>,
  names: string[]
): Record<string, Value> =>
  Object.fromEntries(
    Object.entries(fields).filter(([name]) => !names.includes(name))
  )

const placeOf = (reference_id: unknown, field: unknown): string =>
  JSON.stringify([reference_id, field])

/**
 * Collects the rows for the products in the fields of one entry, without those in a
 * field that does not count. `current` are its rows of now.
 */
function productRows(entry_id: string, current: LiveRow[] = []) {
  const productKeyOf = (row: LiveRow) =>
    `${placeOf(row.reference_id, row.field)} ${row.product_id}`
  const ids = new Map(current.map((row) => [productKeyOf(row), row.id]))
  const rows: LiveRow[] = []
  return {
    /** Those in the fields of one row of the definition's table. */
    add(definition: WithTable, values: BlockValues, reference_id: string) {
      const reference = referenceOf(definition)
      for (const name of productFieldsOf(definition)) {
        productIdsIn(definition, name, values).forEach((product_id, rank) => {
          const row = {
            entry_id,
            reference,
            reference_id,
            field: name,
            product_id,
            rank,
          }
          rows.push({ id: ids.get(productKeyOf(row)), ...row })
        })
      }
      // Those of a field that is gone stay with the row, as a column would.
      rows.push(
        ...current.filter(
          (row) =>
            row.reference_id === reference_id &&
            !Object.keys(definition.fields).includes(String(row.field))
        )
      )
    },
    all: () => rows,
  }
}

/** None for a value of another kind, which an old version can have in a preview. */
function productIdsIn(
  definition: WithTable,
  name: string,
  values: BlockValues
): string[] {
  const field = definition.fields[name]
  if (!field || field.kind === "list" || !isInUse(definition, field, values)) {
    return []
  }
  const parsed = field.parse(values[name] ?? field.empty)
  return "value" in parsed ? (parsed.value as string[]) : []
}

/** Puts the products of an entry in its rows: those of a definition's fields. */
export function productsIn(
  rows: LiveRows
): (definition: WithTable, row: LiveRow) => LiveRow {
  const byPlace = new Map<string, unknown[]>()
  for (const row of [...(rows[productModel] ?? [])].sort(byRank)) {
    const place = placeOf(row.reference_id, row.field)
    byPlace.set(place, [...(byPlace.get(place) ?? []), row.product_id])
  }
  return (definition, row) => ({
    ...row,
    ...Object.fromEntries(
      productFieldsOf(definition).map((name) => [
        name,
        byPlace.get(placeOf(row.id, name)) ?? [],
      ])
    ),
  })
}

/** The ids of the live rows that can have translations in Medusa. */
export function translatedRowIds(
  entryId: string,
  { published_at, rows }: Pick<LiveState, "published_at" | "rows">
): string[] {
  const textless = [channelModel, localeModel, productModel, ...joinModels()]
  return published_at === null
    ? []
    : [
        entryId,
        ...Object.entries(rows).flatMap(([model, modelRows]) =>
          textless.includes(model)
            ? []
            : modelRows.flatMap(({ id }) => (id === undefined ? [] : [id]))
        ),
      ]
}

/**
 * The id of the row with the type's own fields, of an entry that is live.
 * `undefined` for a type that is gone, which an undo must not stop at.
 */
export function typeRowId(
  type: string,
  { rows }: LiveState
): string | undefined {
  const definition = contentTypes.get(type)
  return definition && String(rows[definition.model]?.[0]?.id)
}

/**
 * The own fields of a live entry, as its type's table has them, with the ids that are
 * in a join table. Without the items of lists.
 */
export function ownRow(
  definition: Pick<Definition, "model" | "fields">,
  rows: LiveRows
): LiveRow {
  return {
    ...rows[definition.model]?.[0],
    ...Object.fromEntries(
      joinsOf(definition).map(([name, { model, column }]) => [
        name,
        [...(rows[model] ?? [])].sort(byRank).map((row) => row[column]),
      ])
    ),
  }
}

/** For rows with a `rank`: blocks, items of a list and what a field names. */
export function byRank(a: LiveRow, b: LiveRow): number {
  return Number(a.rank) - Number(b.rank)
}

/** The live channels in the form that content has them. */
export function toChannelIds({
  all_channels,
  rows,
}: LiveState): string[] | null {
  return all_channels
    ? null
    : (rows[channelModel] ?? []).map((row) => String(row.sales_channel_id))
}

/**
 * The channels that a live entry is limited to. `null` for all: one that is not in
 * all channels always has some.
 */
export function liveChannelIds({ rows }: LiveEntry): string[] | null {
  const ids = (rows[channelModel] ?? []).map((row) =>
    String(row.sales_channel_id)
  )
  return ids.length === 0 ? null : ids
}

/** The live addresses in the form that content has them. */
export function toAddresses({
  slug,
  rows,
}: Pick<LiveState, "slug" | "rows">): Addresses {
  return {
    slug,
    translations: Object.fromEntries(
      (rows[localeModel] ?? []).map((row) => [
        String(row.locale),
        { slug: String(row.slug ?? "") },
      ])
    ),
  }
}

/**
 * The address in each language that has one of its own now, or had one before.
 * In every other language it is the original's. `previous_slug` is there when
 * the address in the language was another one before.
 */
export function localeAddresses(
  now: Addresses,
  previous?: Addresses
): LocaleAddress[] {
  const locales = [now, previous].flatMap((addresses) =>
    Object.entries(addresses?.translations ?? {}).flatMap(
      ([locale, { slug }]) => (slug === "" ? [] : [locale])
    )
  )
  return [...new Set(locales)].sort().flatMap((locale): LocaleAddress[] => {
    const slug = addressIn(now, locale)
    const previousSlug = previous && addressIn(previous, locale)
    if (!slug) {
      return []
    }
    return [
      {
        locale,
        slug,
        ...(previousSlug &&
          previousSlug !== slug && { previous_slug: previousSlug }),
      },
    ]
  })
}

/** Its own address in the language, or else the original's. */
export function addressIn(
  { slug, translations }: Addresses,
  locale: string
): string | null {
  return translations[locale]?.slug || slug
}

/** Whether a live entry is on in a language, which it is without a row for it. */
export function isLiveIn(rows: LiveRows, locale: string): boolean {
  return !rows[localeModel]?.some(
    (row) => row.locale === locale && row.is_enabled === false
  )
}

/** Whether a live block is shown in a language, or with `null` in the original. */
export function isShownIn(
  { locales }: LiveRow,
  locale: string | null
): boolean {
  return (
    locales === null ||
    (Array.isArray(locales) && locales.includes(locale ?? ORIGINAL))
  )
}

/**
 * `undefined` for an entry that is not live. One that is off in the language is
 * shown in the original.
 */
export function toLiveEntry(
  entry: Pick<LiveState, "title" | "slug" | "published_at"> & {
    id: string
    type: string
    record_id: string | null
  },
  rows: LiveRows,
  homepageId: string | undefined,
  locale: string | null
): LiveEntry | undefined {
  const { id, type, title, slug, published_at } = entry
  return published_at === null
    ? undefined
    : {
        id,
        type,
        ...recordIdsOf(entry),
        title,
        slug: slug ?? "",
        published_at: new Date(published_at).toISOString(),
        is_homepage: id === homepageId,
        locale: locale !== null && isLiveIn(rows, locale) ? locale : null,
        rows,
      }
}

function definitionOf(
  definitions: ReadonlyMap<string, Definition>,
  type: string
): Definition {
  const definition = definitions.get(type)
  if (!definition) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      `The type "${type}" has no definition.`
    )
  }
  return definition
}
