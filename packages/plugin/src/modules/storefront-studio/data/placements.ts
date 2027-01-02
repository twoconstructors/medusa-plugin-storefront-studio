import type { Context } from "@medusajs/framework/types"
import { MedusaError } from "@medusajs/framework/utils"
import { isStorableText } from "../../../definitions/storable-text"
import type { EntryRow } from "../entries"
import { EntryInUseError } from "../errors"
import {
  describeSlot,
  HOMEPAGE,
  isCovered,
  isDefaultSlot,
  isRoleOfType,
  placementRoles,
  refuseRoleOfType,
  toPlacement,
  type Placement,
  type PlacementSlot,
  type PlacementSummary,
  type PreviousPlacement,
} from "../placements"
import { inTurn } from "../turns"
import { historyOf, lockEntry_, notFound } from "./entries"
import type { Internals, PlacementRow } from "./internals"
import { lockKeys, read, singleChannel, textArray, timeOf } from "./sql"

/* Where entries are used. */

export async function findPlacedEntryId(
  internals: Internals,
  { role, sales_channel_id }: PlacementSlot,
  sharedContext: Context
): Promise<string | undefined> {
  const channel = sales_channel_id === null ? [] : [sales_channel_id]
  const [placement] = await findPlacements(
    `role = ? and sales_channel_id ${channel.length > 0 ? "= ?" : "is null"}`,
    [role, ...channel],
    sharedContext
  )
  return placement?.entry_id
}

export async function listPlacements(
  internals: Internals,
  page: { offset: number; limit: number },
  sharedContext: Context
): Promise<{ placements: Placement[]; count: number }> {
  const from = "from storefront_studio_placement where deleted_at is null"
  const [{ count }] = await read<{ count: string }>(
    `select count(*) as count ${from}`,
    [],
    sharedContext
  )
  const placements = await read<Placement>(
    `select id, role, sales_channel_id, entry_id ${from}
     order by role, sales_channel_id nulls first limit ? offset ?`,
    [page.limit, page.offset],
    sharedContext
  )
  return { placements, count: Number(count) }
}

export async function setPlacement(
  internals: Internals,
  input: PlacementSlot & { entry_id: string },
  sharedContext: Context
): Promise<{ placement: Placement; previous: PreviousPlacement }> {
  const { row, replaced } = await inTurn([input.entry_id], () =>
    internals.inTransaction(
      (context) => setPlacement_(internals, input, context),
      sharedContext
    )
  )
  const placement = toPlacement(row)
  return {
    placement,
    previous: {
      role: placement.role,
      sales_channel_id: placement.sales_channel_id,
      // Set by the commit.
      changed_at: row.updated_at,
      placement: replaced,
    },
  }
}

async function setPlacement_(
  internals: Internals,
  input: PlacementSlot & { entry_id: string },
  sharedContext: Context
): Promise<{ row: PlacementRow; replaced: Placement | null }> {
  const { role, sales_channel_id, entry_id } = input
  refuseRoleOfType(role)
  if (!placementRoles.has(role)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `There is no role "${role}".`
    )
  }
  const entry = await lockEntry_(internals, entry_id, sharedContext)
  if (!entry) {
    throw notFound(entry_id)
  }
  const problem = await placementProblem(entry, input, sharedContext)
  if (problem !== undefined) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, problem)
  }

  await lockSlots([input], sharedContext)
  const current = await findPlacement_(internals, input, sharedContext)
  // A copy, because the write can change the row that was found.
  const replaced = current ? toPlacement(current) : null
  // Another entry gets a new id, so that a removal with the old id, from an
  // outdated list, does not remove what someone else has set since.
  const id = replaced?.entry_id === entry_id ? replaced.id : undefined
  const row = await writePlacement_(
    internals,
    { id, role, sales_channel_id, entry_id },
    current,
    sharedContext
  )
  return { row, replaced }
}

export async function removePlacement(
  internals: Internals,
  id: string,
  sharedContext: Context
): Promise<Placement> {
  return await internals.inTransaction(
    (context) => removePlacement_(internals, id, context),
    sharedContext
  )
}

async function removePlacement_(
  internals: Internals,
  id: string,
  sharedContext: Context
): Promise<Placement> {
  const find = () => findPlacements("id = ?", [id], sharedContext)
  const found = await find()
  found.forEach(({ role }) => refuseRoleOfType(role))
  if (found.some(isDefaultSlot)) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "The default can be replaced but not removed."
    )
  }
  await lockSlots(found, sharedContext)
  // Again, because it can have been replaced or removed before the lock.
  const [removed] = await deletePlacements_(
    internals,
    await find(),
    sharedContext
  )
  if (!removed) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `There is no placement with the id "${id}".`
    )
  }
  return removed
}

export async function removeChannelPlacements(
  internals: Internals,
  channelId: string,
  sharedContext: Context
): Promise<Placement[]> {
  return await internals.inTransaction(
    (context) => removeChannelPlacements_(internals, channelId, context),
    sharedContext
  )
}

async function removeChannelPlacements_(
  internals: Internals,
  channelId: string,
  sharedContext: Context
): Promise<Placement[]> {
  const find = async () =>
    (
      await findPlacements("sales_channel_id = ?", [channelId], sharedContext)
    ).filter(({ role }) => !isRoleOfType(role))
  const found = await find()
  await lockSlots(found, sharedContext)
  // Again, because one that was replaced before the lock has a new id. Only
  // the roles that were found are locked.
  const roles = new Set(found.map(({ role }) => role))
  return await deletePlacements_(
    internals,
    (await find()).filter(({ role }) => roles.has(role)),
    sharedContext
  )
}

export async function listOwnRoles(
  internals: Internals,
  channelId: string,
  sharedContext: Context
): Promise<string[]> {
  const placements = await findPlacements(
    "sales_channel_id = ?",
    [channelId],
    sharedContext
  )
  return placements.flatMap(({ role }) => (isRoleOfType(role) ? [role] : []))
}

/** Deletes placements that were read under the lock on their slots. */
async function deletePlacements_(
  internals: Internals,
  placements: Placement[],
  sharedContext: Context
): Promise<Placement[]> {
  await internals.placements.delete(
    placements.map(({ id }) => id),
    sharedContext
  )
  return placements
}

export async function undoPlacementChange(
  internals: Internals,
  previous: PreviousPlacement,
  sharedContext: Context
): Promise<void> {
  const undo = () =>
    internals.inTransaction(
      (context) => undoPlacementChange_(internals, previous, context),
      sharedContext
    )
  await (previous.placement
    ? inTurn([previous.placement.entry_id], undo)
    : undo())
}

async function undoPlacementChange_(
  internals: Internals,
  previous: PreviousPlacement,
  sharedContext: Context
): Promise<void> {
  const { changed_at, placement: old } = previous
  // Before the lock on the role and channel, as when a placement is set.
  const entry =
    old && (await lockEntry_(internals, old.entry_id, sharedContext))
  await lockSlots([previous], sharedContext)
  const current = await findPlacement_(internals, previous, sharedContext)
  if (timeOf(current?.updated_at) !== timeOf(changed_at)) {
    return
  }

  if (!old) {
    if (current) {
      await internals.placements.delete(current.id, sharedContext)
    }
    return
  }
  const problem = entry
    ? await placementProblem(entry, old, sharedContext)
    : "It was deleted."
  if (problem !== undefined) {
    internals.logger.warn(
      `The entry "${old.entry_id}" is not put back as ${describeSlot(old)}, although the change is undone. ${problem}`
    )
    return
  }
  await writePlacement_(internals, old, current, sharedContext)
}

/**
 * Writes a placement of a locked entry, under the lock on its slot, in place of
 * the current one there. Without an `id` it gets a new one.
 */
export async function writePlacement_(
  internals: Internals,
  placement: Omit<Placement, "id"> & { id?: string },
  current: PlacementRow | undefined,
  sharedContext: Context
): Promise<PlacementRow> {
  if (current && current.id !== placement.id) {
    // Runs at once, and the write below on the commit: the unique indexes
    // never see two.
    await internals.placements.delete(current.id, sharedContext)
  }
  // The time also when nothing else changes: someone wants this placement now,
  // and the undo of an earlier change has to see that.
  return await internals.placements.upsert(
    { ...placement, updated_at: new Date() },
    sharedContext
  )
}

export async function findPlacement_(
  internals: Internals,
  { role, sales_channel_id }: PlacementSlot,
  sharedContext: Context
): Promise<PlacementRow | undefined> {
  const [row] = await internals.placements.list(
    { role, sales_channel_id },
    {},
    sharedContext
  )
  return row
}

/** `condition` is SQL. The default comes first. */
async function findPlacements(
  condition: string,
  values: string[],
  sharedContext: Context
): Promise<Placement[]> {
  // PostgreSQL would fail on them, and no placement can have them.
  if (!values.every(isStorableText)) {
    return []
  }
  return await read<Placement>(
    `select id, role, sales_channel_id, entry_id
     from storefront_studio_placement
     where ${condition} and deleted_at is null
     order by role, sales_channel_id nulls first`,
    values,
    sharedContext
  )
}

/** Each entry's placements, as an entry has them. */
export async function placementsByEntry(
  entryIds: string[],
  sharedContext: Context
): Promise<Map<string, PlacementSummary[]>> {
  const found = await findPlacements(
    `entry_id = any(${textArray(entryIds)})`,
    entryIds,
    sharedContext
  )
  const result = new Map<string, PlacementSummary[]>()
  for (const { entry_id, ...placement } of found) {
    result.set(entry_id, [...(result.get(entry_id) ?? []), placement])
  }
  return result
}

export async function placementsOf(
  entryId: string,
  sharedContext: Context
): Promise<PlacementSummary[]> {
  const placements = await placementsByEntry([entryId], sharedContext)
  return placements.get(entryId) ?? []
}

/**
 * The id of the homepage that an answer for these channels has: the own one of a
 * single channel, or else the default. It can be offline: see `undoLiveChange`.
 */
export async function findHomepageId(
  channelIds: string[],
  sharedContext: Context
): Promise<string | undefined> {
  const single = singleChannel(channelIds)
  const placements = await findPlacements(
    `role = ? and (sales_channel_id is null
       or sales_channel_id = any(${textArray(single)}))`,
    [HOMEPAGE, ...single],
    sharedContext
  )
  // The default comes first.
  return placements.at(-1)?.entry_id
}

/** Refuses to take a locked entry offline while it has placements. */
export async function refusePlaced(
  entryId: string,
  sharedContext: Context
): Promise<void> {
  const placements = await placementsOf(entryId, sharedContext)
  if (placements.length > 0) {
    throw new EntryInUseError(placements)
  }
}

/** Why a locked entry, as it is live, cannot be used there, if it cannot. */
async function placementProblem(
  entry: EntryRow,
  slot: PlacementSlot,
  sharedContext: Context
): Promise<string | undefined> {
  const type = placementRoles.get(slot.role)
  if (entry.type !== type) {
    return `Only an entry of the type "${type}" can have the role "${slot.role}".`
  }
  if (entry.published_at === null) {
    return "The entry is not live. Publish it first."
  }
  const channels = entry.all_channels
    ? null
    : await read<{ sales_channel_id: string }>(
        `select sales_channel_id from storefront_studio_entry_channel
         where entry_id = ? and deleted_at is null`,
        [entry.id],
        sharedContext
      )
  const channelIds =
    channels && channels.map(({ sales_channel_id }) => sales_channel_id)
  if (isCovered(slot, channelIds)) {
    const history = await historyOf(entry.id, sharedContext)
    return history.ends_at || history.scheduled?.ends_at
      ? "The entry has a time at which it goes offline. Take that away first."
      : undefined
  }
  return slot.sales_channel_id === null
    ? "Only an entry that is live in all sales channels can be the default."
    : `The entry is not live in the sales channel "${slot.sales_channel_id}".`
}

/** Makes others wait who are about to change one of these placements. */
export async function lockSlots(
  slots: PlacementSlot[],
  sharedContext: Context
): Promise<void> {
  await lockKeys(slots.map(slotKey), sharedContext)
}

export const slotKey = ({ role, sales_channel_id }: PlacementSlot): string =>
  `storefront_studio_placement:${role}:${sales_channel_id ?? ""}`
