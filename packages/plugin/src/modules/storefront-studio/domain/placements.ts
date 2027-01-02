import { MedusaError } from "@medusajs/framework/utils"
import {
  contentTypes,
  type ContentError,
  type DraftContent,
} from "../../../definitions"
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
  /** `null` when there was none before. */
  placement: Placement | null
}

export const HOMEPAGE = "homepage"

/**
 * The type that an entry must have for a role that editors give. The roles of the
 * types themselves are not here: their placements are made with the entries.
 */
export const placementRoles: ReadonlyMap<string, string> = new Map([
  [HOMEPAGE, "page"],
])

export const isDefaultSlot = ({ sales_channel_id }: PlacementSlot): boolean =>
  sales_channel_id === null

/**
 * What an entry of a type with a role is for: a channel, or by default, and for a
 * type with places also one of them. `undefined` for any other type.
 */
export function slotOf(
  type: string,
  sales_channel_id: string | null,
  place: string | null = null
): PlacementSlot | undefined {
  const { role, hasPlaces } = contentTypes.get(type) ?? {}
  if (role === undefined) {
    return undefined
  }
  if (hasPlaces && place === null) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      `An entry of the type "${type}" needs a place.`
    )
  }
  return { role: hasPlaces ? `${role}:${place}` : role, sales_channel_id }
}

/** Whether placements with this role are made and deleted with their entries. */
export const isRoleOfType = (role: string): boolean =>
  [...contentTypes.values()].some((type) =>
    type.hasPlaces ? role.startsWith(`${type.role}:`) : type.role === role
  )

/** Refuses to set or remove a placement that is made with its entry. */
export function refuseRoleOfType(role: string): void {
  if (isRoleOfType(role)) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      `The placement for "${role}" is made and deleted with its entry.`
    )
  }
}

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
