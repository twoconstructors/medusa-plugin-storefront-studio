import type { Placement } from "../../modules/storefront-studio/placements"

/** The data of the event for a placement that was removed. */
export const removedPlacementData = ({
  role,
  sales_channel_id,
  entry_id,
}: Placement) => ({
  role,
  sales_channel_id,
  entry_id: null,
  previous_entry_id: entry_id,
})
