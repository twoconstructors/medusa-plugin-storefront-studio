import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import { deleteEntryOfGone } from "./delete-entry-of-gone"
import { unknownChannels } from "./unknown-channels"

/**
 * Deletes the entry that a sales channel which is gone has in a role, and returns
 * what an event has of it. `null` when there is none, or when the channel is there.
 * Has no compensation, because deleting is permanent.
 */
export const deleteChannelEntryStep = createStep(
  "delete-channel-entry",
  async (
    slot: { role: string; sales_channel_id: string },
    { container }
  ) => {
    const service = container.resolve<StorefrontStudioService>(
      STOREFRONT_STUDIO_MODULE
    )
    return new StepResponse(
      await deleteEntryOfGone(container, {
        find: async () => await service.findPlacedEntryId(slot),
        isThere: async () =>
          (await unknownChannels(container, [slot.sales_channel_id])).length ===
          0,
      })
    )
  }
)
