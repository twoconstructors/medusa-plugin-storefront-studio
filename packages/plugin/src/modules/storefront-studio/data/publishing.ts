import type { Context } from "@medusajs/framework/types"
import {
  contentTypes,
  withoutReplaces,
  withoutUsedReplaces,
  type DraftContent,
  type StoredContent,
} from "../../../definitions"
import { isSame } from "../../../definitions/is-same"
import {
  toDraft,
  toDraftSummary,
  toEntry,
  type Draft,
  type EntryRow,
  type EntryWith,
  type VersionRow,
} from "../entries"
import {
  InvalidContentError,
  RevisionConflictError,
  ScheduleChangedError,
} from "../errors"
import {
  addressIn,
  NOT_LIVE,
  toAddresses,
  toChannelIds,
  toLiveRows,
  translatedRowIds,
  type LiveState,
  type PreviousLive,
} from "../live"
import {
  nextOldAddresses,
  NO_ADDRESSES,
  type OldAddressRow,
} from "../old-addresses"
import {
  checkPlacements,
  describeSlot,
  isCovered,
  type PlacementSummary,
} from "../placements"
import {
  toDate,
  toScheduledRow,
  toTimeText,
  type Schedule,
  type ScheduledRow,
} from "../schedule"
import { inTurn } from "../turns"
import {
  changeOldAddresses_,
  checkAddresses,
  lockAddresses,
  takenLanguages,
} from "./addresses"
import {
  hasEnded,
  lastVersion,
  lockDraft_,
  lockEntry_,
  notFound,
  scheduleOf,
} from "./entries"
import { imageIdsOf, lockImages, lockImagesOf, writeImageUse_ } from "./images"
import type { Internals } from "./internals"
import { namedEntryIds, readLive_, writeLive_ } from "./live-rows"
import { placementsOf, refusePlaced } from "./placements"
import {
  deleteScheduled_,
  findScheduled_,
  refuseEnd,
  refuseOffline,
  writeScheduled_,
} from "./schedule"
import { timeOf } from "./sql"
import { changeTexts_, type ChangeTexts } from "./texts"

/* Publishing, unpublishing and the undo of both. */

export type PublishEntryInput = {
  id: string
  /** Of the draft. Not looked at with `scheduled_id`. */
  revision: number
  content: DraftContent
  user_id: string | null
  scheduled_id?: string
  /** When it goes offline. `null` for never. */
  ends_at?: Date | string | null
}

export async function publishEntry(
  internals: Internals,
  input: PublishEntryInput,
  sharedContext: Context
): Promise<{ entry: EntryWith<Draft>; previous: PreviousLive }> {
  const imageIds = await imageIdsOf(input.id, input.content, sharedContext)
  const {
    row,
    draft,
    version,
    live,
    old_addresses,
    placements,
    scheduled,
    completed,
  } = await inTurn(
    [input.id, ...namedEntryIds(input.content), ...imageIds],
    () =>
      internals.inTransaction(
        (context) => publishEntry_(internals, input, imageIds, context),
        sharedContext
      )
  )
  return {
    // As `retrieveEntry` returns it once its texts are in Medusa.
    entry: toEntry(
      row,
      // One that was saved since a schedule can have some of its own.
      draft.revision === version.revision
        ? withoutReplaces(toDraft(draft))
        : toDraft(draft),
      { revision: version.revision, ends_at: toTimeText(version.ends_at) },
      placements
    ),
    previous: {
      entry_id: input.id,
      // Set by the commit.
      changed_at: row.updated_at,
      version_id: version.id,
      live,
      old_addresses,
      scheduled,
      ends_at: toTimeText(version.ends_at),
      completed,
    },
  }
}

async function publishEntry_(
  internals: Internals,
  input: PublishEntryInput,
  imageIds: string[],
  sharedContext: Context
): Promise<{
  row: EntryRow
  draft: VersionRow
  version: VersionRow
  live: LiveState
  old_addresses: OldAddressRow[]
  placements: PlacementSummary[]
  scheduled: ScheduledRow | null
  completed: PreviousLive["completed"]
}> {
  const { id, content, user_id, scheduled_id } = input
  const images = await lockImages(imageIds, sharedContext)
  const entry = await lockEntry_(internals, id, sharedContext)
  let draft = entry && (await lockDraft_(internals, id, sharedContext))
  if (!entry || !draft) {
    throw notFound(id)
  }
  const scheduled = await findScheduled_(internals, id, sharedContext)
  const source = scheduled_id === undefined ? draft : scheduled
  if (!source || (scheduled_id ?? draft.id) !== source.id) {
    throw new ScheduleChangedError()
  }
  if (source === draft && draft.revision !== input.revision) {
    throw new RevisionConflictError(toDraftSummary(draft), "published")
  }
  const { revision } = source

  const live = await readLive_(internals, entry, sharedContext)
  const { type } = entry
  await lockAddresses(type, [toAddresses(live), content], sharedContext)
  const { slug, sales_channel_ids, translations } = content
  const placements = await placementsOf(id, sharedContext)
  const errors = [
    ...(await checkAddresses(
      internals,
      { id, type, slug, sales_channel_ids, translations },
      sharedContext
    )),
    ...checkPlacements(placements, sales_channel_ids),
  ]
  if (errors.length > 0) {
    throw new InvalidContentError(errors)
  }

  const last = await lastVersion(id, sharedContext)
  const publishedAt = new Date()
  const chosenEnd = source === draft ? input.ends_at : source.ends_at
  if (chosenEnd) {
    await refuseEnd(entry, sharedContext)
  }
  // One that has passed would take the entry offline again at once.
  const currentEnd =
    entry.published_at !== null &&
    last?.ends_at &&
    new Date(last.ends_at) > publishedAt
      ? last.ends_at
      : null
  const completed = completedDraft(type, draft.content, source.content, content)
  const before = completed && {
    revision: draft.revision,
    content: draft.content,
  }
  const taken = scheduled && toScheduledRow(scheduled)
  const version = await internals.versions.upsert(
    {
      entry_id: id,
      status: "published",
      number: (last?.number ?? 0) + 1,
      revision,
      title: content.title,
      slug: content.slug,
      content,
      starts_at: source === draft ? null : source.starts_at,
      ends_at: toDate(chosenEnd === undefined ? currentEnd : chosenEnd),
      created_by: user_id,
      updated_by: user_id,
      created_at: publishedAt,
    },
    sharedContext
  )
  await writeImageUse_(internals, id, version.id, images, sharedContext)
  if (taken) {
    await deleteScheduled_(internals, taken.id, sharedContext)
  }
  if (completed) {
    draft = await writeDraftContent_(
      internals,
      draft.id,
      completed,
      sharedContext
    )
  }
  const row = await writeLive_(
    internals,
    id,
    live.rows,
    {
      title: content.title,
      // Only an entry of a type without addresses has none.
      slug: content.slug === "" ? null : content.slug,
      published_at: publishedAt,
      all_channels: sales_channel_ids === null,
      // Until `changeTexts` has written the new ones.
      texts_version_id: live.texts_version_id,
      rows: toLiveRows(entry, content, live.rows),
    },
    sharedContext
  )
  const old_addresses = await changeOldAddresses_(
    internals,
    entry,
    (rows) => nextOldAddresses(rows, toAddresses(live), content, publishedAt),
    sharedContext
  )
  return {
    row,
    draft,
    version,
    live,
    old_addresses,
    placements,
    scheduled: taken ?? null,
    completed: before,
  }
}

/**
 * Only what a publish adds, which is no save, so the revision stays. Medusa moves the
 * time of the last save all the same.
 */
async function writeDraftContent_(
  internals: Internals,
  id: string,
  content: StoredContent,
  sharedContext: Context
): Promise<VersionRow> {
  return await internals.versions.upsert({ id, content }, sharedContext)
}

export async function unpublishEntry(
  internals: Internals,
  id: string,
  isEnd: boolean,
  sharedContext: Context
): Promise<{ entry: EntryWith<Draft>; previous: PreviousLive | null }> {
  const { row, draft, live, old_addresses, placements, scheduled } =
    await inTurn([id], () =>
      internals.inTransaction(
        (context) => unpublishEntry_(internals, id, isEnd, context),
        sharedContext
      )
    )
  return {
    // Nothing is read after the commit: a failure there could not be undone.
    entry: toEntry(row, toDraft(draft), { scheduled }, placements),
    previous: live && {
      entry_id: id,
      changed_at: row.updated_at,
      version_id: null,
      live,
      old_addresses,
    },
  }
}

async function unpublishEntry_(
  internals: Internals,
  id: string,
  isEnd: boolean,
  sharedContext: Context
): Promise<{
  row: EntryRow
  draft: VersionRow
  live: LiveState | null
  old_addresses: OldAddressRow[]
  placements: PlacementSummary[]
  scheduled: Schedule | null
}> {
  const entry = await lockEntry_(internals, id, sharedContext)
  const draft = entry && (await lockDraft_(internals, id, sharedContext))
  if (!entry || !draft) {
    throw notFound(id)
  }
  if (isEnd && !hasEnded(entry, await lastVersion(id, sharedContext))) {
    throw new ScheduleChangedError()
  }
  const scheduled = await scheduleOf(id, sharedContext)
  refuseOffline(entry.type)
  if (entry.published_at === null) {
    // It can have some: see `undoLiveChange`.
    const placements = await placementsOf(id, sharedContext)
    // Marks the row, so that the undo of an earlier unpublish sees that
    // someone else wants the entry offline too.
    const row = await internals.entries.update(
      { id, updated_at: new Date() },
      sharedContext
    )
    return {
      row,
      draft,
      live: null,
      old_addresses: [],
      placements,
      scheduled,
    }
  }
  await refusePlaced(id, sharedContext)
  const live = await readLive_(internals, entry, sharedContext)
  await lockAddresses(entry.type, [toAddresses(live)], sharedContext)
  const row = await writeLive_(
    internals,
    id,
    live.rows,
    NOT_LIVE,
    sharedContext
  )
  const old_addresses = await changeOldAddresses_(
    internals,
    entry,
    (rows) =>
      nextOldAddresses(rows, toAddresses(live), NO_ADDRESSES, new Date()),
    sharedContext
  )
  return { row, draft, live, old_addresses, placements: [], scheduled }
}

export async function undoLiveChange(
  internals: Internals,
  previous: PreviousLive,
  changeTexts: ChangeTexts | undefined,
  sharedContext: Context
): Promise<void> {
  await internals.inTransaction(
    (context) => undoLiveChange_(internals, previous, changeTexts, context),
    sharedContext
  )
}

async function undoLiveChange_(
  internals: Internals,
  {
    entry_id: id,
    changed_at,
    version_id,
    live,
    old_addresses,
    scheduled,
    ends_at,
    completed,
  }: PreviousLive,
  changeTexts: ChangeTexts | undefined,
  sharedContext: Context
): Promise<void> {
  const entry = await lockEntry_(internals, id, sharedContext)
  // Every publish, unpublish and undo of one writes the entry's row.
  if (!entry || timeOf(entry.updated_at) !== timeOf(changed_at)) {
    return
  }
  const { type } = entry
  const current = await readLive_(internals, entry, sharedContext)
  // A placement does not, so that a workflow that publishes an entry, places
  // it and then fails can undo both. One that the old state does not cover was
  // set since, by someone else or by a change that could not be undone. Of a
  // type with a role, it is there from the start and counts only while live.
  const placements =
    contentTypes.get(type)?.role === undefined
      ? await placementsOf(id, sharedContext)
      : []
  const uncovered =
    live.published_at === null
      ? placements
      : placements.filter((slot) => !isCovered(slot, toChannelIds(live)))
  if (uncovered.length > 0) {
    internals.logger.warn(
      `The entry "${id}" stays as it is live, although the change is undone: it is in use as ${uncovered.map(describeSlot).join(", ")}.`
    )
    await changeTexts_(
      internals,
      entry,
      current,
      { row_ids: [], isExpected: false },
      changeTexts,
      sharedContext
    )
    return
  }

  // Otherwise an image that is only in the old version could be deleted while
  // this makes it live again. One that is gone already stays gone.
  await lockImagesOf(id, sharedContext)
  const old = toAddresses(live)
  await lockAddresses(type, [toAddresses(current), old], sharedContext)
  const taken = await takenLanguages(
    { id, type, ...old, sales_channel_ids: toChannelIds(live) },
    sharedContext
  )
  if (taken.length > 0) {
    const names = taken.map(({ locale }) =>
      locale === null
        ? `"${old.slug}"`
        : `"${addressIn(old, locale)}" in the language "${locale}"`
    )
    internals.logger.warn(
      `The entry "${id}" is offline: undoing a change needed what another entry has now as its address in one of its sales channels: ${names.join(", ")}.`
    )
  }
  const next = taken.length > 0 ? NOT_LIVE : live
  await writeLive_(internals, id, current.rows, next, sharedContext)
  await changeOldAddresses_(
    internals,
    entry,
    () =>
      taken.length > 0
        ? nextOldAddresses(old_addresses, old, NO_ADDRESSES, new Date())
        : old_addresses,
    sharedContext
  )
  if (version_id !== null) {
    const undone = await lastVersion(id, sharedContext)
    await internals.versions.delete(version_id, sharedContext)
    await internals.imageUsage.delete({ version_id }, sharedContext)
    const isEndChanged =
      undone?.id === version_id && timeOf(undone.ends_at) !== timeOf(ends_at)
    const last = isEndChanged && (await lastVersion(id, sharedContext))
    // Someone has chosen it for the entry meanwhile, not for this version.
    if (last && next.published_at !== null) {
      await internals.versions.upsert(
        {
          id: last.id,
          ends_at: toDate(undone.ends_at),
          refusal: undone.refusal,
        },
        sharedContext
      )
    }
  }
  // Unless someone scheduled it again since.
  if (scheduled && !(await findScheduled_(internals, id, sharedContext))) {
    await writeScheduled_(internals, entry, scheduled, sharedContext)
  }
  // Otherwise a post would keep the day of a publish that never was.
  const draft = completed && (await lockDraft_(internals, id, sharedContext))
  if (draft?.revision === completed?.revision && draft && completed) {
    await writeDraftContent_(
      internals,
      draft.id,
      completed.content,
      sharedContext
    )
  }
  await changeTexts_(
    internals,
    entry,
    next,
    {
      row_ids: [
        ...translatedRowIds(id, current),
        ...translatedRowIds(id, live),
      ],
      isExpected: true,
    },
    changeTexts,
    sharedContext
  )
}

/**
 * The draft as a publish changes it, if it does: in the type's own fields, an empty
 * day is filled in and the entries that are gone are left out. `source` is what was
 * published, the draft itself or what was scheduled. A field that was changed in the
 * draft since then stays as it is, and what the draft still has of the schedule's
 * `replaces` goes, because the publish has used it up.
 */
function completedDraft(
  type: string,
  draft: StoredContent,
  source: StoredContent,
  published: DraftContent
): StoredContent | undefined {
  const names = Object.entries(contentTypes.get(type)?.fields ?? {}).flatMap(
    ([name, field]) =>
      field.kind !== "list" &&
      (field.kind === "entries" || field.isPublishDay) &&
      !isSame(source.fields[name] ?? field.empty, published.fields[name]) &&
      isSame(
        draft.fields[name] ?? field.empty,
        source.fields[name] ?? field.empty
      )
        ? [name]
        : []
  )
  const fields = Object.fromEntries(
    names.map((name) => [name, published.fields[name]])
  )
  // The draft's own `replaces` are left out where it is read, by its revision.
  const settled = source === draft ? draft : withoutUsedReplaces(draft, source)
  return names.length === 0 && (source === draft || isSame(settled, draft))
    ? undefined
    : { ...settled, fields: { ...settled.fields, ...fields } }
}
