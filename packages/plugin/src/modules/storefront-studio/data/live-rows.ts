import type { Context } from "@medusajs/framework/types"
import {
  contentTypes,
  joinsOf,
  type Definition,
  type DraftContent,
} from "../../../definitions"
import type { EntryRow } from "../domain/entries"
import {
  joinModels,
  liveModels,
  NOT_LIVE,
  productFilter,
  productModel,
  type LiveRow,
  type LiveRows,
  type LiveState,
} from "../domain/live"
import { lockEntry_ } from "./entries"
import type { Internals } from "./internals"
import { read, readLocked, textArray } from "./sql"

/* The rows of an entry in the live tables. */

/**
 * Plain copies of the rows that these entries have in the tables of these models, by
 * the entry and the model. `type` is for only the products in its own fields.
 */
export async function readRows_(
  internals: Internals,
  modelNames: string[],
  entryIds: string[],
  sharedContext: Context,
  type?: Definition
): Promise<Map<string, LiveRows>> {
  const result = new Map(
    entryIds.map((id): [string, LiveRows] => [
      id,
      Object.fromEntries(modelNames.map((model) => [model, []])),
    ])
  )
  const tables = internals.live
  const joins = new Set([productModel, ...joinModels()])
  for (const model of modelNames) {
    const rows = await tables.get(model)?.list(
      {
        entry_id: entryIds,
        ...(model === productModel && productFilter(type)),
      },
      {},
      sharedContext
    )
    const copies = await internals.repository.serialize<LiveRow[]>(rows ?? [])
    for (const copy of copies) {
      const { updated_at: _updated, deleted_at: _deleted, ...row } = copy
      if (joins.has(model)) {
        // Its relations, whose ids it has too. A store can give a field these names.
        delete row.entry
        delete row.category
      }
      result.get(String(row.entry_id))?.[model]?.push(row)
    }
  }
  return result
}

/** What is live of a locked entry, in every live table, for a change to it. */
export async function readLive_(
  internals: Internals,
  entry: EntryRow,
  sharedContext: Context
): Promise<LiveState> {
  return await readState_(
    internals,
    entry,
    [...internals.live.keys()],
    sharedContext
  )
}

/**
 * The same to only read it, in one snapshot: in the tables that its type can have. In
 * another one there can be rows from before a change of the definitions.
 */
export async function readShown_(
  internals: Internals,
  entry: EntryRow,
  sharedContext: Context
): Promise<LiveState> {
  return entry.published_at === null
    ? NOT_LIVE
    : await readState_(internals, entry, liveModels(entry.type), sharedContext)
}

async function readState_(
  internals: Internals,
  entry: EntryRow,
  modelNames: string[],
  sharedContext: Context
): Promise<LiveState> {
  const { id, title, slug, published_at, all_channels } = entry
  const found = await readRows_(internals, modelNames, [id], sharedContext)
  return {
    title,
    slug,
    published_at,
    all_channels,
    texts_version_id: entry.texts_version_id ?? null,
    rows: found.get(id) ?? {},
  }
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

/** The entries that show a product while they are live. */
export async function listEntryIdsWithProduct(
  internals: Internals,
  productId: string,
  sharedContext: Context
): Promise<string[]> {
  const found = await read<{ entry_id: string }>(
    `select distinct entry_id from storefront_studio_product_in_entry
     where product_id = ? and deleted_at is null order by entry_id`,
    [productId],
    sharedContext
  )
  return found.map(({ entry_id }) => entry_id)
}

export async function removeProductFrom_(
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
      const joined = rows[model] ?? []
      const ids = joined.map((row) => String(row[column]))
      if (ids.length === 0) {
        continue
      }
      const found = await readLocked<{ id: string }>(
        `select id from storefront_studio_entry
         where id = any(?::text[]) and type = ?
           and deleted_at is null
         order by id for key share`,
        [textArray(ids), entryType],
        sharedContext
      )
      const known = new Set<unknown>(found.map(({ id }) => id))
      result[model] = joined.filter((row) => known.has(row[column]))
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
