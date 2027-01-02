import type { Context } from "@medusajs/framework/types"
import {
  blockTypesOf,
  contentTypes,
  countByLanguage,
  describeContentType,
  describeDefinition,
  type StoredContent,
} from "../../../definitions"
import type { EntryRow } from "../entries"
import { NOT_LIVE, translatedRowIds, typeRowId, type LiveState } from "../live"
import type { TextState } from "../texts"
import { findEntry, lockEntry_ } from "./entries"
import type { Internals } from "./internals"
import { readLive_ } from "./live-rows"
import { inOneSnapshot, read, timeOf } from "./sql"

/* The texts of entries in Medusa, and the counts of their translations. */

/** A change to what is live, for the texts in Medusa that follow it. */
export type LiveChange = {
  entry_id: string
  /** The `updated_at` that the change gave the entry's row. */
  changed_at: Date | string | null
  /** The rows with texts that were live before it. */
  row_ids: string[]
}

/**
 * Changes the texts in Medusa while the entry is locked, or reads them. The
 * second argument tells whether the entry is still as the change left it; for an
 * undo, whether the change was undone. Returns whether Medusa has the texts of
 * the live version now.
 */
export type ChangeTexts = (
  state: TextState,
  isExpected: boolean
) => Promise<boolean>

/** The drafts that `addTranslationCounts` locks at once. */
const DRAFTS_AT_ONCE = 100

/**
 * Replaces the counts of an entry's translations with those of its new draft,
 * in the transaction that writes the draft and under the draft's lock.
 */
export async function writeTranslationCounts_(
  internals: Internals,
  { id: entry_id, type }: Pick<EntryRow, "id" | "type">,
  content: StoredContent,
  sharedContext: Context
): Promise<void> {
  const current = await internals.translations.list(
    { entry_id },
    {},
    sharedContext
  )
  const ids = new Map(current.map(({ locale, id }) => [locale, id]))
  const definition = contentTypes.get(type)
  const rows = countByLanguage(content, {
    type: definition && describeContentType(definition),
    blockTypes: [...blockTypesOf(type).values()].map(describeDefinition),
  }).map((counts) => ({ ...counts, id: ids.get(counts.locale), entry_id }))
  const kept = new Set(rows.map(({ id }) => id))
  await internals.translations.delete(
    current.flatMap(({ id }) => (kept.has(id) ? [] : [id])),
    sharedContext
  )
  await internals.translations.upsert(rows, sharedContext)
}

export async function addTranslationCounts(
  internals: Internals,
  sharedContext: Context
): Promise<number> {
  return await internals.inTransaction(
    (context) => addTranslationCounts_(internals, context),
    sharedContext
  )
}

async function addTranslationCounts_(
  internals: Internals,
  sharedContext: Context
): Promise<number> {
  // With a lock, which gives the content that the last save left.
  const drafts = await read<{
    id: string
    type: string
    content: StoredContent
  }>(
    `select e.id, e.type, v.content from storefront_studio_entry_version v
     join storefront_studio_entry e on e.id = v.entry_id and e.deleted_at is null
     where v.status = 'draft' and v.deleted_at is null
       and not exists (
         select 1 from storefront_studio_entry_translation t
         where t.entry_id = v.entry_id and t.locale is null
           and t.deleted_at is null
       )
     order by v.entry_id limit ? for update of v`,
    [DRAFTS_AT_ONCE],
    sharedContext
  )
  for (const { content, ...entry } of drafts) {
    await writeTranslationCounts_(internals, entry, content, sharedContext)
  }
  return drafts.length
}

export async function readTextState(
  internals: Internals,
  id: string,
  sharedContext: Context
): Promise<TextState> {
  return await internals.inTransaction(
    (context) => readTextState_(internals, id, context),
    inOneSnapshot(sharedContext)
  )
}

async function readTextState_(
  internals: Internals,
  id: string,
  sharedContext: Context
): Promise<TextState> {
  const entry = await findEntry(internals.service, id, sharedContext)
  const live = entry
    ? await readLive_(internals, entry, sharedContext)
    : NOT_LIVE
  return await textState_(internals, entry, live, [], sharedContext)
}

export async function changeTexts(
  internals: Internals,
  change: LiveChange,
  changeTexts: ChangeTexts,
  sharedContext: Context
): Promise<Date | null> {
  const row = await internals.inTransaction(
    (context) => lockAndChangeTexts_(internals, change, changeTexts, context),
    sharedContext
  )
  // Set by the commit.
  return row?.updated_at ?? null
}

async function lockAndChangeTexts_(
  internals: Internals,
  { entry_id, changed_at, row_ids }: LiveChange,
  changeTexts: ChangeTexts,
  sharedContext: Context
): Promise<EntryRow | undefined> {
  const entry = await lockEntry_(internals, entry_id, sharedContext)
  const live = entry
    ? await readLive_(internals, entry, sharedContext)
    : NOT_LIVE
  return await changeTexts_(
    internals,
    entry,
    live,
    {
      row_ids,
      isExpected:
        entry !== undefined && timeOf(entry.updated_at) === timeOf(changed_at),
    },
    changeTexts,
    sharedContext
  )
}

/**
 * Runs `changeTexts` for a locked entry, and remembers whose texts Medusa has.
 * Returns the entry's row if that was written.
 */
export async function changeTexts_(
  internals: Internals,
  entry: EntryRow | undefined,
  live: LiveState,
  { row_ids, isExpected }: { row_ids: string[]; isExpected: boolean },
  changeTexts: ChangeTexts | undefined,
  sharedContext: Context
): Promise<EntryRow | undefined> {
  if (!changeTexts) {
    return undefined
  }
  const state = await textState_(internals, entry, live, row_ids, sharedContext)
  const isWritten = await changeTexts(state, isExpected)
  return isWritten && state.live
    ? await internals.entries.update(
        {
          id: state.live.id,
          texts_version_id: state.live.version_id,
          updated_at: new Date(),
        },
        sharedContext
      )
    : undefined
}

async function textState_(
  internals: Internals,
  entry: EntryRow | undefined,
  live: LiveState,
  rowIds: string[],
  sharedContext: Context
): Promise<TextState> {
  const ids = entry ? translatedRowIds(entry.id, live) : []
  const state: TextState = {
    changed_at: entry?.updated_at ?? null,
    live: null,
    base: null,
    gone_ids: [...new Set(rowIds)].filter((id) => !ids.includes(id)),
  }
  if (!entry || live.published_at === null) {
    return state
  }
  const findVersion = async (filters: object) => {
    const [version] = await internals.versions.list(
      { entry_id: entry.id, status: "published", ...filters },
      { order: { number: "DESC" }, take: 1 },
      sharedContext
    )
    return (
      version && {
        version_id: version.id,
        revision: version.revision,
        content: version.content,
      }
    )
  }
  const current = await findVersion({})
  if (!current) {
    return state
  }
  const { id, type } = entry
  const baseId = live.texts_version_id
  return {
    ...state,
    live: { id, type, type_row_id: typeRowId(type, live), ...current },
    base:
      baseId === null
        ? null
        : baseId === current.version_id
          ? current
          : ((await findVersion({ id: baseId })) ?? null),
  }
}
