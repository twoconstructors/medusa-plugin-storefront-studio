import type { Context } from "@medusajs/framework/types"
import { contentTypes, joinsOf, type DraftContent } from "../../../definitions"
import type { EntryRow } from "../entries"
import {
  productFilter,
  productModel,
  type LiveRow,
  type LiveRows,
  type LiveState,
} from "../live"
import { inTurn } from "../turns"
import { lockEntry_ } from "./entries"
import type { Internals } from "./internals"
import { read } from "./sql"

/* The rows of an entry in the live tables. */

/**
 * What is live of an entry. Before a write, the entry must be locked; to only
 * read it, one snapshot is enough.
 */
export async function readLive_(
  internals: Internals,
  entry: EntryRow,
  sharedContext: Context
): Promise<LiveState> {
  const rows: LiveRows = {}
  for (const [model, table] of internals.live) {
    const found = await table.list(
      {
        entry_id: entry.id,
        ...(model === productModel && productFilter()),
      },
      {},
      sharedContext
    )
    // A copy, because the write that follows changes the rows it finds.
    const copies = await internals.repository.serialize<LiveRow[]>(found)
    rows[model] = copies.map(
      ({ updated_at: _updated, deleted_at: _deleted, ...row }) => row
    )
  }
  const { title, slug, published_at, all_channels } = entry
  const texts_version_id = entry.texts_version_id ?? null
  return { title, slug, published_at, all_channels, texts_version_id, rows }
}

/**
 * Replaces what is live of a locked entry: updates the rows whose ids stay,
 * adds the new ones and deletes the rest.
 */
export async function writeLive_(
  internals: Internals,
  id: string,
  current: LiveRows,
  next: LiveState,
  sharedContext: Context
): Promise<EntryRow> {
  const nextRows = await withoutGone(next.rows, sharedContext)
  for (const [model, table] of internals.live) {
    const rows = (nextRows[model] ?? []).map((row) => toRowData(row))
    const kept = new Set(rows.map((row) => row.id))
    const removed = (current[model] ?? []).flatMap((row) =>
      row.id !== undefined && !kept.has(row.id) ? [row.id] : []
    )
    await table.delete(removed, sharedContext)
    await table.upsert(rows, sharedContext)
  }
  return await internals.entries.update(
    {
      id,
      title: next.title,
      slug: next.slug,
      published_at: next.published_at && new Date(next.published_at),
      all_channels: next.all_channels,
      texts_version_id: next.texts_version_id,
    },
    sharedContext
  )
}

export async function removeProduct(
  internals: Internals,
  productId: string,
  isThere: () => Promise<boolean>,
  sharedContext: Context
): Promise<string[]> {
  const found = await read<{ entry_id: string }>(
    `select distinct entry_id from storefront_studio_product_in_entry
     where product_id = ? and deleted_at is null order by entry_id`,
    [productId],
    sharedContext
  )
  const removed: string[] = []
  for (const { entry_id } of found) {
    const isRemoved = await inTurn([entry_id], () =>
      internals.service.removeProductFrom(entry_id, productId, isThere)
    )
    if (isRemoved) {
      removed.push(entry_id)
    }
  }
  return removed
}

export async function removeProductFrom(
  internals: Internals,
  entryId: string,
  productId: string,
  isThere: () => Promise<boolean>,
  sharedContext: Context
): Promise<boolean> {
  return await internals.inTransaction(
    (context) =>
      removeProductFrom_(internals, entryId, productId, isThere, context),
    sharedContext
  )
}

async function removeProductFrom_(
  internals: Internals,
  entryId: string,
  productId: string,
  isThere: () => Promise<boolean>,
  sharedContext: Context
): Promise<boolean> {
  await lockEntry_(internals, entryId, sharedContext)
  if (await isThere()) {
    return false
  }
  await internals
    .ownTable(productModel)
    .delete({ entry_id: entryId, product_id: productId }, sharedContext)
  return true
}

/**
 * The rows without those of a join table that name an entry that is gone, which an
 * undo can have, or a publish when it is deleted meanwhile. The others cannot be
 * deleted until the transaction ends. Before any of the rows is written, or a delete
 * of one of them and this would wait for each other.
 */
async function withoutGone(
  rows: LiveRows,
  sharedContext: Context
): Promise<LiveRows> {
  const result = { ...rows }
  for (const type of contentTypes.values()) {
    for (const [, { model, column, entryType }] of joinsOf(type)) {
      const ids = (rows[model] ?? []).map((row) => String(row[column]))
      if (ids.length === 0) {
        continue
      }
      const found = await read<{ id: string }>(
        `select id from storefront_studio_entry
         where id in (${ids.map(() => "?").join(", ")}) and type = ?
           and deleted_at is null
         order by id for key share`,
        [...ids, entryType],
        sharedContext
      )
      const known = new Set<unknown>(found.map(({ id }) => id))
      result[model] = rows[model].filter((row) => known.has(row[column]))
    }
  }
  return result
}

/**
 * The ids of the entries that content names, which a publish has to lock. Without its
 * type, which is not known yet, so it can have too many.
 */
export const namedEntryIds = ({ fields }: DraftContent): string[] =>
  [...contentTypes.values()].flatMap((type) =>
    joinsOf(type).flatMap(([name]) => {
      const ids = fields[name]
      return Array.isArray(ids) ? ids.map(String) : []
    })
  )

/** A workflow turns the dates of what it undoes into texts. */
function toRowData({ created_at, ...row }: LiveRow): LiveRow {
  return created_at === undefined
    ? row
    : { ...row, created_at: new Date(created_at as string | Date) }
}
