import type { ContentError, DraftContent } from "../../definitions"
import { ENTRY_IN_USE } from "./errors"

/** What a placement is for: one role, in one channel or as the default. */
export type PlacementSlot = {
  role: string
  /** `null` for the default: every channel without a placement of its own. */
  sales_channel_id: string | null
}

/** A placement as its entry has it. */
export type PlacementSummary = { id: string } & PlacementSlot

export type Placement = PlacementSummary & { entry_id: string }

/** What a change to a placement replaced, so that it can be undone. */
export type PreviousPlacement = PlacementSlot & {
  /** The `updated_at` that the change gave the row, or `null` if it removed it. */
  changed_at: Date | string | null
  /** `null` when the change added the row. */
  placement: Placement | null
}

export const HOMEPAGE = "homepage"

/** The type that an entry must have for a role. */
export const placementRoles: ReadonlyMap<string, string> = new Map([
  [HOMEPAGE, "page"],
])

export function toPlacement(row: Placement): Placement {
  const { id, role, sales_channel_id, entry_id } = row
  return { id, role, sales_channel_id, entry_id }
}

/** Whether an entry in these channels can be used there. `null` is all. */
export function isCovered(
  { sales_channel_id }: PlacementSlot,
  channelIds: DraftContent["sales_channel_ids"]
): boolean {
  return (
    channelIds === null ||
    (sales_channel_id !== null && channelIds.includes(sales_channel_id))
  )
}

/** The error on publishing a placed entry with channels that leave one out. */
export function checkPlacements(
  placements: PlacementSummary[],
  channelIds: DraftContent["sales_channel_ids"]
): ContentError[] {
  const left = placements.filter((slot) => !isCovered(slot, channelIds))
  return left.length > 0
    ? [
        {
          path: "sales_channel_ids",
          code: ENTRY_IN_USE,
          message: `These sales channels leave out where the entry is in use: ${left
            .map(describeSlot)
            .join(", ")}.`,
        },
      ]
    : []
}

export function describeSlot({ role, sales_channel_id }: PlacementSlot): string {
  return sales_channel_id === null
    ? `"${role}" by default`
    : `"${role}" of the sales channel "${sales_channel_id}"`
}
