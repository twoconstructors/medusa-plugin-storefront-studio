import type { Context } from "@medusajs/framework/types"
import { MedusaError } from "@medusajs/framework/utils"
import {
  contentTypes,
  withoutReplaces,
  type DraftContent,
  type RecordIds,
  type StoredContent,
} from "../../../definitions"
import {
  recordIdsOf,
  toDraftSummary,
  type Draft,
  type EntryHistory,
  type EntryRow,
  type EntryWith,
  type VersionRow,
} from "../domain/entries"
import {
  EntryChangedError,
  InvalidContentError,
  RevisionConflictError,
} from "../domain/errors"
import { toAddresses, translatedRowIds, type Addresses } from "../domain/live"
import { isDefaultSlot, slotOf, type PlacementSummary } from "../domain/placements"
import type { TextState } from "../domain/texts"
import { lockAddresses } from "./addresses"
import {
  checkIds_,
  refuseIds,
  withIds,
  type ContentWithIds,
} from "./content-ids"
import {
  findEntry,
  findRecordEntry,
  hasWrittenTexts,
  historyOf,
  lockDraft_,
  lockEntry_,
  notFound,
} from "./entries"
import { lockImages, lockImagesOf, writeImageUse_ } from "./images"
import type { Internals } from "./internals"
import { readLive_ } from "./live-rows"
import {
  findPlacement_,
  lockSlots,
  placementsOf,
  refusePlaced,
  writePlacement_,
} from "./placements"
import { lockKeys, read } from "./sql"
import { writeTranslationCounts_ } from "./texts"
import { retrieveEntry_ } from "./versions"

/* Creating, saving and deleting entries. */

/** What a save replaced, so that the save can be undone. */
export type PreviousDraft = {
  entry_id: string
  /** The revision the save made. */
  saved_revision: number
  content: StoredContent
  updated_by: string | null
}

export type CreateEntryInput = {
  type: string
  /** What the entry describes, for a type that describes records of Medusa. */
  record_id?: string | null
  /** For a type with a role: whose entry it is. `null` for the default. */
  sales_channel_id?: string | null
  /** For a type with places: the one that it is for, such as `header`. */
  place?: string | null
  /**
   * `null` when it was to be a copy, and there is nothing to copy: then only an
   * entry that is there already can be returned.
   */
  content: DraftContent | null
  user_id: string | null
}

export type SaveDraftInput = {
  id: string
  /** The one that the change is based on. */
  revision: number
  content: DraftContent
  /**
   * In a restore, the content of the version. Its blocks and items count as stored
   * in place of the draft's, so their ids stay.
   */
  restored?: ContentWithIds
  user_id: string | null
}

export async function createEntry_(
  internals: Internals,
  input: CreateEntryInput,
  imageIds: string[],
  sharedContext: Context
): Promise<
  | { entry: EntryRow; version: VersionRow; placements: PlacementSummary[] }
  | { existing: EntryWith<Draft> }
> {
  const { type, record_id = null, sales_channel_id = null, place } = input
  if ((contentTypes.get(type)?.record !== undefined) !== (record_id !== null)) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      `An entry of the type "${type}" ${record_id === null ? "needs" : "cannot have"} a record that it describes.`
    )
  }
  const images = await lockImages(imageIds, sharedContext)
  if (record_id !== null) {
    await lockKeys(
      [`storefront_studio_record:${type}:${record_id}`],
      sharedContext
    )
    // Read after the lock, so this finds what another one has just created.
    const id = await findRecordEntry(type, record_id, sharedContext)
    if (id !== undefined) {
      return { existing: await retrieveEntry_(internals, id, sharedContext) }
    }
  }
  const slot = slotOf(type, sales_channel_id, place)
  if (slot) {
    await lockSlots([slot], sharedContext)
    // Read after the lock, as above.
    const current = await findPlacement_(internals, slot, sharedContext)
    if (current) {
      return {
        existing: await retrieveEntry_(
          internals,
          current.entry_id,
          sharedContext
        ),
      }
    }
  }
  // Only now, because it does not matter when there is an entry already.
  if (input.content === null) {
    throw new InvalidContentError([
      contentTypes.get(type)?.hasPlaces
        ? {
            path: "copy_from",
            code: "nothing_to_copy",
            message: "There is nothing of this type with this id to copy.",
          }
        : {
            path: "copy_default",
            code: "nothing_to_copy",
            message: "There is no default to copy yet.",
          },
    ])
  }
  // There is no earlier draft that an id could come from.
  refuseIds(type, input.content, () => true)
  const content = withIds(type, input.content)
  const entry = await internals.entries.create(
    { type, record_id },
    sharedContext
  )
  const placement =
    slot &&
    (await writePlacement_(
      internals,
      { ...slot, entry_id: entry.id },
      undefined,
      sharedContext
    ))
  const version = await internals.versions.upsert(
    {
      entry_id: entry.id,
      status: "draft",
      revision: 1,
      title: content.title,
      slug: content.slug,
      content,
      created_by: input.user_id,
      updated_by: input.user_id,
    },
    sharedContext
  )
  await writeTranslationCounts_(internals, entry, content, sharedContext)
  await writeImageUse_(internals, entry.id, version.id, images, sharedContext)
  return {
    entry,
    version,
    placements: placement && slot ? [{ id: placement.id, ...slot }] : [],
  }
}

/**
 * Deletes the entry and its rows in every table, under the locks of the entry,
 * its draft and its live addresses. Returns its type, what it describes and its
 * addresses, if there was one. `isUndo` is for undoing its creation, and refuses
 * one that was changed since when a second create would return it.
 */
export async function deleteEntryRows_(
  internals: Internals,
  id: string,
  removeTexts: ((state: TextState) => Promise<void>) | undefined,
  isUndo: boolean,
  sharedContext: Context
): Promise<
  { type: string; record: RecordIds; addresses: Addresses } | undefined
> {
  const entry = await lockEntry_(internals, id, sharedContext)
  if (!entry) {
    return undefined
  }
  const { type } = entry
  const { record, role, canLoseDefault } = contentTypes.get(type) ?? {}
  // One of a type with a role is always placed, and its placement goes with it.
  const placements =
    role === undefined ? [] : await placementsOf(id, sharedContext)
  if (role === undefined) {
    await refusePlaced(id, sharedContext)
  } else if (!isUndo && !canLoseDefault && placements.some(isDefaultSlot)) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "This is used wherever there is nothing else, so it cannot be deleted."
    )
  }
  const keepsChanged = isUndo && (record !== undefined || role !== undefined)
  // Before Medusa's texts are touched. Nobody can publish it from here on.
  if (keepsChanged) {
    await refuseChanged(id, sharedContext)
  }
  const live = await readLive_(internals, entry, sharedContext)
  const addresses = toAddresses(live)
  // Before the locks on the addresses, which other entries can wait for.
  await removeTexts?.({
    changed_at: entry.updated_at,
    live: null,
    base: null,
    // Medusa can have a translation of the entry's own row also when nothing
    // of it is live.
    gone_ids: [...new Set([id, ...translatedRowIds(id, live)])],
  })
  // A save holds only this lock, and one that is not done yet would leave its
  // new rows behind. Not before `removeTexts`, which needs a connection while
  // saves that wait for the lock hold theirs.
  await lockDraft_(internals, id, sharedContext)
  // Again, for a save that was done in between.
  if (keepsChanged) {
    await refuseChanged(id, sharedContext)
  }
  // Someone who deletes one of its images deletes the same rows of its use.
  await lockImagesOf(id, sharedContext)
  await lockAddresses(type, [addresses], sharedContext)
  // A create for one of them waits, and then makes a new entry.
  await lockSlots(placements, sharedContext)
  for (const table of internals.owned) {
    await table.delete({ entry_id: id }, sharedContext)
  }
  await internals.entries.delete(id, sharedContext)
  return { type, record: recordIdsOf(entry), addresses }
}

export async function saveDraft_(
  internals: Internals,
  input: SaveDraftInput,
  imageIds: string[],
  sharedContext: Context
): Promise<{
  entry: EntryRow
  history: EntryHistory
  version: VersionRow
  previous: PreviousDraft
  placements: PlacementSummary[]
}> {
  const images = await lockImages(imageIds, sharedContext)
  const draft = await lockDraft_(internals, input.id, sharedContext)
  const entry = await findEntry(internals, input.id, sharedContext)
  if (!draft || !entry) {
    throw notFound(input.id)
  }
  if (draft.revision !== input.revision) {
    throw new RevisionConflictError(toDraftSummary(draft))
  }

  await checkIds_(
    internals,
    entry,
    input.content,
    draft.content,
    input.restored,
    sharedContext
  )
  const history = await historyOf(input.id, sharedContext)
  const isWritten = await hasWrittenTexts(entry, draft, sharedContext)
  const content = withIds(entry.type, input.content)
  const revision = draft.revision + 1
  const version = await internals.versions.upsert(
    {
      id: draft.id,
      revision,
      title: content.title,
      slug: content.slug,
      content,
      updated_by: input.user_id,
    },
    sharedContext
  )
  await writeTranslationCounts_(internals, entry, content, sharedContext)
  await writeImageUse_(internals, entry.id, version.id, images, sharedContext)
  return {
    entry,
    history,
    version,
    previous: {
      entry_id: input.id,
      saved_revision: revision,
      // The undo makes a new revision of it, for which it is not used up.
      content: isWritten ? withoutReplaces(draft.content) : draft.content,
      updated_by: draft.updated_by,
    },
    placements: await placementsOf(input.id, sharedContext),
  }
}

export async function undoSaveDraft_(
  internals: Internals,
  previous: PreviousDraft,
  imageIds: string[],
  sharedContext: Context
): Promise<void> {
  const images = await lockImages(imageIds, sharedContext)
  const draft = await lockDraft_(internals, previous.entry_id, sharedContext)
  const entry = await findEntry(
    internals,
    previous.entry_id,
    sharedContext
  )
  if (!entry || draft?.revision !== previous.saved_revision) {
    return
  }
  await internals.versions.upsert(
    {
      id: draft.id,
      revision: previous.saved_revision + 1,
      title: previous.content.title,
      slug: previous.content.slug,
      content: previous.content,
      updated_by: previous.updated_by,
    },
    sharedContext
  )
  await writeTranslationCounts_(
    internals,
    entry,
    previous.content,
    sharedContext
  )
  await writeImageUse_(internals, entry.id, draft.id, images, sharedContext)
}

/** Refuses a locked entry that was saved, scheduled or published since it was created. */
async function refuseChanged(
  entryId: string,
  sharedContext: Context
): Promise<void> {
  const changed = await read(
    `select 1 from storefront_studio_entry_version
     where entry_id = ? and deleted_at is null
       and (status <> 'draft' or revision > 1) limit 1`,
    [entryId],
    sharedContext
  )
  if (changed.length > 0) {
    throw new EntryChangedError()
  }
}
