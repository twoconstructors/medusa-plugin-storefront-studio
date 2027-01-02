import type { Context } from "@medusajs/framework/types"
import { MedusaError } from "@medusajs/framework/utils"
import { contentTypes } from "../../../definitions"
import {
  toDraft,
  type Draft,
  type EntryRow,
  type EntryWith,
  type VersionRow,
} from "../entries"
import { RevisionConflictError, ScheduleChangedError } from "../errors"
import {
  nothingScheduled,
  toDate,
  toSchedule,
  toScheduledRow,
  toTimeText,
  type Due,
  type PreviousEnd,
  type PreviousSchedule,
  type Refusal,
  type ScheduledRow,
  type ScheduleEntryInput,
} from "../schedule"
import { inTurn } from "../turns"
import {
  hasEnded,
  lastVersion,
  lockDraft_,
  lockEntry_,
  notFound,
} from "./entries"
import { imageIdsIn, imageIdsOf, lockImages, writeImageUse_ } from "./images"
import type { Internals } from "./internals"
import { refusePlaced } from "./placements"
import { isLiveVersion, read, timeOf } from "./sql"
import { retrieveEntry_ } from "./versions"

/* What is to go live or offline at a time. */

/** The scheduled version of an entry, which must be locked before a change to it. */
export async function findScheduled_(
  internals: Internals,
  entryId: string,
  sharedContext: Context
): Promise<VersionRow | undefined> {
  const [scheduled] = await internals.versions.list(
    { entry_id: entryId, status: "scheduled" },
    {},
    sharedContext
  )
  return scheduled
}

export async function deleteScheduled_(
  internals: Internals,
  versionId: string,
  sharedContext: Context
): Promise<void> {
  await internals.imageUsage.delete({ version_id: versionId }, sharedContext)
  await internals.versions.delete(versionId, sharedContext)
}

/**
 * Writes the scheduled version of a locked entry, which must have none. Without an
 * `id` it gets a new one. An image that is gone stays gone.
 */
export async function writeScheduled_(
  internals: Internals,
  { id: entry_id, type }: Pick<EntryRow, "id" | "type">,
  row: Omit<ScheduledRow, "id"> & { id?: string },
  sharedContext: Context
): Promise<VersionRow> {
  const images = await lockImages(imageIdsIn(type, row.content), sharedContext)
  const version = await internals.versions.upsert(
    {
      ...row,
      entry_id,
      status: "scheduled",
      number: null,
      title: row.content.title,
      slug: row.content.slug,
      starts_at: toDate(row.starts_at),
      ends_at: toDate(row.ends_at),
      updated_by: row.created_by,
      // A workflow turns the dates of what it undoes into texts.
      created_at: new Date(row.created_at),
    },
    sharedContext
  )
  await writeImageUse_(internals, entry_id, version.id, images, sharedContext)
  return version
}

export async function retrieveScheduled(
  internals: Internals,
  entryId: string,
  scheduledId: string,
  sharedContext: Context
): Promise<Draft> {
  const [version] = await internals.service.listStorefrontStudioEntryVersions(
    { id: scheduledId, entry_id: entryId, status: "scheduled" },
    {},
    sharedContext
  )
  if (!version) {
    throw new ScheduleChangedError()
  }
  return toDraft(version)
}

export async function scheduleEntry(
  internals: Internals,
  input: ScheduleEntryInput,
  sharedContext: Context
): Promise<{ entry: EntryWith<Draft>; previous: PreviousSchedule }> {
  const imageIds = await imageIdsOf(input.id, input.content, sharedContext)
  const { entry, version, previous, publishedId } = await inTurn(
    [input.id, ...imageIds],
    () =>
      internals.inTransaction(
        (context) => scheduleEntry_(internals, input, imageIds, context),
        sharedContext
      )
  )
  return {
    entry: { ...entry, scheduled: toSchedule(version) },
    previous: {
      entry_id: input.id,
      published_id: publishedId,
      left_id: version.id,
      scheduled: previous,
    },
  }
}

async function scheduleEntry_(
  internals: Internals,
  input: ScheduleEntryInput,
  imageIds: string[],
  sharedContext: Context
): Promise<{
  entry: EntryWith<Draft>
  version: VersionRow
  previous: ScheduledRow | null
  publishedId: string | null
}> {
  const { id, scheduled_id, ends_at } = input
  // Before the other locks, as in a save.
  await lockImages(imageIds, sharedContext)
  const { row, entry, scheduled, publishedId } = await lockSchedule_(
    internals,
    id,
    sharedContext
  )
  if (scheduled_id === null) {
    if (entry.draft.revision !== input.revision) {
      throw new RevisionConflictError(entry.draft, "scheduled")
    }
  } else if (scheduled?.id !== scheduled_id) {
    throw new ScheduleChangedError()
  }
  if (ends_at !== null) {
    await refuseEnd(row, sharedContext)
  }
  const previous = scheduled && toScheduledRow(scheduled)
  if (previous) {
    await deleteScheduled_(internals, previous.id, sharedContext)
  }
  const version = await writeScheduled_(
    internals,
    row,
    {
      revision: input.revision,
      content: input.content,
      starts_at: input.starts_at,
      starts_on: input.starts_on,
      ends_at,
      refusal: null,
      created_by: input.user_id,
      created_at: new Date(),
    },
    sharedContext
  )
  return { entry, version, previous: previous ?? null, publishedId }
}

/** The entry and what is scheduled of it, for a change to that. */
async function lockSchedule_(
  internals: Internals,
  id: string,
  sharedContext: Context
): Promise<{
  row: EntryRow
  entry: EntryWith<Draft>
  scheduled: VersionRow | undefined
  /** The last version in its history. */
  publishedId: string | null
}> {
  const row = await lockEntry_(internals, id, sharedContext)
  if (!row) {
    throw notFound(id)
  }
  await lockDraft_(internals, id, sharedContext)
  return {
    row,
    // Before anything is written, after which nothing should read it.
    entry: await retrieveEntry_(internals, id, sharedContext),
    scheduled: await findScheduled_(internals, id, sharedContext),
    publishedId: (await lastVersion(id, sharedContext))?.id ?? null,
  }
}

export async function cancelSchedule(
  internals: Internals,
  id: string,
  sharedContext: Context
): Promise<{ entry: EntryWith<Draft>; previous: PreviousSchedule }> {
  return await inTurn([id], () =>
    internals.inTransaction(
      (context) => cancelSchedule_(internals, id, context),
      sharedContext
    )
  )
}

async function cancelSchedule_(
  internals: Internals,
  id: string,
  sharedContext: Context
): Promise<{ entry: EntryWith<Draft>; previous: PreviousSchedule }> {
  const { entry, scheduled, publishedId } = await lockSchedule_(
    internals,
    id,
    sharedContext
  )
  if (!scheduled) {
    // It can have gone live just now, which whoever cancels it has to know.
    throw nothingScheduled(id)
  }
  const previous = toScheduledRow(scheduled)
  await deleteScheduled_(internals, previous.id, sharedContext)
  return {
    entry: { ...entry, scheduled: null },
    previous: {
      entry_id: id,
      published_id: publishedId,
      left_id: null,
      scheduled: previous,
    },
  }
}

export async function undoSchedule(
  internals: Internals,
  previous: PreviousSchedule,
  sharedContext: Context
): Promise<void> {
  await inTurn([previous.entry_id], () =>
    internals.inTransaction(
      (context) => undoSchedule_(internals, previous, context),
      sharedContext
    )
  )
}

async function undoSchedule_(
  internals: Internals,
  { entry_id, published_id, left_id, scheduled }: PreviousSchedule,
  sharedContext: Context
): Promise<void> {
  const entry = await lockEntry_(internals, entry_id, sharedContext)
  const current =
    entry && (await findScheduled_(internals, entry_id, sharedContext))
  const last = entry && (await lastVersion(entry_id, sharedContext))
  if (
    !entry ||
    (current?.id ?? null) !== left_id ||
    (last?.id ?? null) !== published_id
  ) {
    return
  }
  if (current) {
    await deleteScheduled_(internals, current.id, sharedContext)
  }
  if (scheduled) {
    await writeScheduled_(internals, entry, scheduled, sharedContext)
  }
}

export async function changeEnd(
  internals: Internals,
  id: string,
  endsAt: Date | string | null,
  sharedContext: Context
): Promise<{ entry: EntryWith<Draft>; previous: PreviousEnd }> {
  return await inTurn([id], () =>
    internals.inTransaction(
      (context) => changeEnd_(internals, id, endsAt, context),
      sharedContext
    )
  )
}

async function changeEnd_(
  internals: Internals,
  id: string,
  endsAt: Date | string | null,
  sharedContext: Context
): Promise<{ entry: EntryWith<Draft>; previous: PreviousEnd }> {
  const { row, entry } = await lockSchedule_(internals, id, sharedContext)
  const last = await lastVersion(id, sharedContext)
  if (row.published_at === null || !last) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "The entry is not live, so it has no end."
    )
  }
  if (endsAt !== null) {
    await refuseEnd(row, sharedContext)
  }
  await internals.versions.upsert(
    { id: last.id, ends_at: toDate(endsAt), refusal: null },
    sharedContext
  )
  return {
    entry: { ...entry, ends_at: toTimeText(endsAt), end_refusal: null },
    previous: {
      entry_id: id,
      version_id: last.id,
      ends_at: last.ends_at,
      refusal: last.refusal,
      changed_to: endsAt,
    },
  }
}

export async function undoChangeEnd(
  internals: Internals,
  previous: PreviousEnd,
  sharedContext: Context
): Promise<void> {
  await internals.inTransaction(
    (context) => undoChangeEnd_(internals, previous, context),
    sharedContext
  )
}

async function undoChangeEnd_(
  internals: Internals,
  { entry_id, version_id, ends_at, refusal, changed_to }: PreviousEnd,
  sharedContext: Context
): Promise<void> {
  await lockEntry_(internals, entry_id, sharedContext)
  const last = await lastVersion(entry_id, sharedContext)
  if (last?.id !== version_id || timeOf(last.ends_at) !== timeOf(changed_to)) {
    return
  }
  await internals.versions.upsert(
    { id: version_id, ends_at: toDate(ends_at), refusal },
    sharedContext
  )
}

export async function listDue(
  internals: Internals,
  sharedContext: Context
): Promise<{ starts: Due[]; ends: Due[] }> {
  const list = async (column: string, condition: string) => {
    const rows = await read<Due>(
      `select v.entry_id, v.id as version_id, v.revision, v.${column} as due_at,
         v.starts_on, v.created_by
       from storefront_studio_entry_version v
       join storefront_studio_entry e
         on e.id = v.entry_id and e.deleted_at is null
       where ${condition} and v.${column} <= ?::timestamptz
         and v.refusal is null and v.deleted_at is null
       order by v.${column}, v.id`,
      [new Date().toISOString()],
      sharedContext
    )
    return rows.map((row) => ({
      ...row,
      due_at: new Date(row.due_at).toISOString(),
    }))
  }
  return {
    starts: await list("starts_at", "v.status = 'scheduled'"),
    ends: await list("ends_at", `v.ends_at is not null and ${isLiveVersion}`),
  }
}

export async function refuseDue(
  internals: Internals,
  { entry_id, version_id }: Pick<Due, "entry_id" | "version_id">,
  refusal: Refusal,
  sharedContext: Context
): Promise<boolean> {
  return await internals.inTransaction(
    (context) => refuseDue_(internals, entry_id, version_id, refusal, context),
    sharedContext
  )
}

async function refuseDue_(
  internals: Internals,
  entryId: string,
  versionId: string,
  refusal: Refusal,
  sharedContext: Context
): Promise<boolean> {
  const entry = await lockEntry_(internals, entryId, sharedContext)
  if (!entry) {
    return false
  }
  const scheduled = await findScheduled_(internals, entryId, sharedContext)
  const last = await lastVersion(entryId, sharedContext)
  const due =
    scheduled?.id === versionId
      ? scheduled
      : last?.id === versionId && hasEnded(entry, last)
        ? last
        : undefined
  if (!due || due.refusal) {
    return false
  }
  await internals.versions.upsert({ id: versionId, refusal }, sharedContext)
  return true
}

/** Refuses a time to go offline for a locked entry that cannot go offline. */
export async function refuseEnd(
  { id, type }: EntryRow,
  sharedContext: Context
): Promise<void> {
  refuseOffline(type)
  await refusePlaced(id, sharedContext)
}

/** Site settings and menus are always live once they were published. */
export function refuseOffline(type: string): void {
  if (contentTypes.get(type)?.role !== undefined) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Content of this type cannot be taken offline."
    )
  }
}
