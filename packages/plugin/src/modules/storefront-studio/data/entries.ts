import type { Context } from "@medusajs/framework/types"
import { MedusaError } from "@medusajs/framework/utils"
import { isStorableText } from "../../../definitions/storable-text"
import type { EntryHistory, EntryRow, VersionRow } from "../entries"
import {
  toSchedule,
  toTimeText,
  type PreviousEnd,
  type Schedule,
} from "../schedule"
import type StorefrontStudioService from "../service"
import type { Internals } from "./internals"
import { read } from "./sql"

/* Finding and locking an entry, its draft and its last versions. */

export async function findEntry(
  service: StorefrontStudioService,
  id: string,
  sharedContext: Context
): Promise<EntryRow | undefined> {
  // PostgreSQL would fail on it, and no entry can have it.
  if (!isStorableText(id)) {
    return undefined
  }
  const [entry] = await service.listStorefrontStudioEntries(
    { id },
    {},
    sharedContext
  )
  return entry
}

export function notFound(id: string): MedusaError {
  return new MedusaError(
    MedusaError.Types.NOT_FOUND,
    `There is no entry with the id "${id}".`
  )
}

/**
 * The entry, which nobody else can publish, unpublish, place or delete until
 * the transaction ends. Always taken before the locks on the draft, on slugs
 * and on placements.
 */
export async function lockEntry_(
  internals: Internals,
  id: string,
  sharedContext: Context
): Promise<EntryRow | undefined> {
  if (isStorableText(id)) {
    await read(
      "select id from storefront_studio_entry where id = ? and deleted_at is null for update",
      [id],
      sharedContext
    )
  }
  // Read after the lock, so this is what the last change left.
  return await findEntry(internals.service, id, sharedContext)
}

/** The draft, which nobody else can change until the transaction ends. */
export async function lockDraft_(
  internals: Internals,
  entryId: string,
  sharedContext: Context
): Promise<VersionRow | undefined> {
  await read(
    `select id from storefront_studio_entry_version
     where entry_id = ? and status = 'draft' and deleted_at is null
     for update`,
    [entryId],
    sharedContext
  )
  // Read after the lock, so this is what the last save left.
  const [draft] = await internals.service.listStorefrontStudioEntryVersions(
    { entry_id: entryId, status: "draft" },
    {},
    sharedContext
  )
  return draft
}

export async function findRecordEntry(
  type: string,
  recordId: string,
  sharedContext: Context
): Promise<string | undefined> {
  const [entry] = await read<{ id: string }>(
    `select id from storefront_studio_entry
     where type = ? and record_id = ? and deleted_at is null`,
    [type, recordId],
    sharedContext
  )
  return entry?.id
}

export async function findRecordEntryId(
  internals: Internals,
  type: string,
  recordId: string,
  sharedContext: Context
): Promise<string | undefined> {
  return await findRecordEntry(type, recordId, sharedContext)
}

export async function findEntryTypes(
  internals: Internals,
  ids: string[],
  sharedContext: Context
): Promise<{ id: string; type: string }[]> {
  return await read<{ id: string; type: string }>(
    `select id, type from storefront_studio_entry
     where id in (select jsonb_array_elements_text(?::jsonb))
       and deleted_at is null`,
    [JSON.stringify(ids)],
    sharedContext
  )
}

/** What each entry has of its last published version and its scheduled one. */
export async function historiesOf(
  entryIds: string[],
  sharedContext: Context
): Promise<Map<string, EntryHistory>> {
  if (entryIds.length === 0) {
    return new Map()
  }
  const rows = await read<
    { entry_id: string; status: "published" | "scheduled" } & Parameters<
      typeof toSchedule
    >[0]
  >(
    `select distinct on (entry_id, status) entry_id, status, id, revision,
       starts_at, ends_at, refusal, created_at, created_by
     from storefront_studio_entry_version
     where status in ('published', 'scheduled') and deleted_at is null
       and entry_id in (${entryIds.map(() => "?").join(", ")})
     order by entry_id, status, number desc`,
    entryIds,
    sharedContext
  )
  const histories = new Map<string, EntryHistory>()
  for (const { entry_id, status, ...version } of rows) {
    histories.set(entry_id, {
      ...histories.get(entry_id),
      ...(status === "scheduled"
        ? { scheduled: toSchedule(version) }
        : {
            revision: version.revision,
            ends_at: toTimeText(version.ends_at),
            end_refusal: version.refusal,
          }),
    })
  }
  return histories
}

export async function historyOf(
  entryId: string,
  sharedContext: Context
): Promise<EntryHistory> {
  return (await historiesOf([entryId], sharedContext)).get(entryId) ?? {}
}

export async function scheduleOf(
  entryId: string,
  sharedContext: Context
): Promise<Schedule | null> {
  return (await historyOf(entryId, sharedContext)).scheduled ?? null
}

type LastVersion = { id: string; number: number } & Pick<
  PreviousEnd,
  "ends_at" | "refusal"
>

/** The newest version in an entry's history. */
export async function lastVersion(
  entryId: string,
  sharedContext: Context
): Promise<LastVersion | undefined> {
  const [version] = await read<LastVersion>(
    `select id, number, ends_at, refusal from storefront_studio_entry_version
     where entry_id = ? and status = 'published' and deleted_at is null
     order by number desc limit 1`,
    [entryId],
    sharedContext
  )
  return version
}

/** Whether the time has come at which a locked entry goes offline. */
export const hasEnded = (
  { published_at }: EntryRow,
  last: LastVersion | undefined
): boolean =>
  published_at !== null &&
  !!last?.ends_at &&
  new Date(last.ends_at) <= new Date()

/** Whether Medusa was given the texts of this revision of the draft. */
export async function hasWrittenTexts(
  { texts_version_id }: EntryRow,
  { revision }: Pick<VersionRow, "revision">,
  sharedContext: Context
): Promise<boolean> {
  // Missing, not `null`, on a row that was created in the same transaction.
  if (!texts_version_id) {
    return false
  }
  const versions = await read<{ revision: number }>(
    `select revision from storefront_studio_entry_version
     where id = ? and deleted_at is null`,
    [texts_version_id],
    sharedContext
  )
  return versions.some((version) => version.revision === revision)
}
