import type { Context } from "@medusajs/framework/types"
import type { SqlEntityManager } from "@medusajs/framework/mikro-orm/postgresql"
import type { DateFilter } from "../entries"
import type { Internals } from "./internals"

/* Parts of SQL, and how it is run, for every subject. */

/** For reading and locking only: raw SQL would not emit Medusa's events. */
export async function read<Row>(
  sql: string,
  values: (string | number)[],
  sharedContext: Context
): Promise<Row[]> {
  const manager = (sharedContext.transactionManager ??
    sharedContext.manager) as SqlEntityManager
  return await manager.execute(sql, values)
}

/**
 * For a transaction whose queries all see one moment. By default each sees what
 * is committed when it starts, so a publish in between would give a visitor the
 * old title with the new blocks.
 */
export function inOneSnapshot(sharedContext: Context): Context {
  return { ...sharedContext, isolationLevel: "repeatable read" }
}

export function timeOf(
  date: Date | string | null | undefined
): number | undefined {
  return date ? new Date(date).getTime() : undefined
}

/** How many rows there are, `from` being the SQL from that word on. */
export async function countOf(
  from: string,
  values: (string | number)[],
  sharedContext: Context
): Promise<number> {
  const [row] = await read<{ count: string }>(
    `select count(*) as count ${from}`,
    values,
    sharedContext
  )
  return Number(row?.count)
}

/** A page of what is selected, and the number of rows on all pages. */
export async function readPage_<Row>(
  internals: Internals,
  columns: string,
  { from, values }: Selection,
  { order, offset, limit }: { order: string; offset: number; limit: number },
  sharedContext: Context
): Promise<{ rows: Row[]; count: number }> {
  const count = await countOf(from, values, sharedContext)
  const rows = await read<Row>(
    `select ${columns} ${from} order by ${order} limit ? offset ?`,
    [...values, limit, offset],
    sharedContext
  )
  return { rows, count }
}

/** Rows in SQL, from `from` on, with the values for its `?`. */
export type Selection = { from: string; values: string[] }

/** Those of a table that are there and pass every condition. */
export const selection = (
  table: string,
  conditions: string[],
  values: string[]
): Selection => {
  const [, alias] = table.split(" ")
  const passes = [`${alias}.deleted_at is null`, ...conditions]
  return { from: `from ${table} where ${passes.join(" and ")}`, values }
}

/** A list in SQL, also an empty one, with a place for each of its texts. */
export function textArray(texts: string[]): string {
  return `array[${texts.map(() => "?").join(", ")}]::text[]`
}

/** A pattern in SQL that finds the text anywhere. */
export function containing(text: string): string {
  return `%${text.replace(/[\\%_]/g, "\\$&")}%`
}

const comparisons: Record<keyof DateFilter, string> = {
  $gte: ">=",
  $gt: ">",
  $lte: "<=",
  $lt: "<",
}

export function addDates(
  column: string,
  filter: DateFilter | undefined,
  add: (condition: string, value: string) => void
): void {
  for (const [operator, comparison] of Object.entries(comparisons)) {
    const date = filter?.[operator as keyof DateFilter]
    if (date) {
      add(`${column} ${comparison} ?::timestamptz`, date.toISOString())
    }
  }
}

/**
 * Locks the keys until the transaction ends, on all servers. They are taken in
 * sorted order, so that two transactions never wait for each other.
 */
export async function lockKeys(
  keys: string[],
  sharedContext: Context
): Promise<void> {
  const sorted = [...new Set(keys)].sort()
  if (sorted.length > 0) {
    await read(
      `select pg_advisory_xact_lock(hashtextextended(key, 0))
       from unnest(${textArray(sorted)}) as keys(key)`,
      sorted,
      sharedContext
    )
  }
}

/** The channel whose own placements count. None for several, which get the default. */
export const singleChannel = (channelIds: string[]): string[] =>
  channelIds.length === 1 ? channelIds : []

/**
 * The condition in SQL that the entry `e` is live in one of the channels, with a
 * place for each of their ids.
 */
export function isInChannels(channelIds: string[]): string {
  return `(e.all_channels or exists (
    select 1 from storefront_studio_entry_channel c
    where c.entry_id = e.id and c.deleted_at is null
      and c.sales_channel_id = any(${textArray(channelIds)})
  ))`
}

/** The condition in SQL that the version `v` of the entry `e` is what is live. */
export const isLiveVersion = `(
  v.status = 'published' and e.published_at is not null and not exists (
    select 1 from storefront_studio_entry_version newer
    where newer.entry_id = v.entry_id and newer.status = 'published'
      and newer.number > v.number and newer.deleted_at is null
  )
)`
