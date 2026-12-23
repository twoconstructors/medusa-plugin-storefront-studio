import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import { putBackPlacements } from "./put-back-placements"

/** Returns the placements that were removed. */
export const removeChannelPlacementsStep = createStep(
  "remove-channel-placements",
  async (channelId: string, { container }) => {
    const service = container.resolve<StorefrontStudioService>(
      STOREFRONT_STUDIO_MODULE
    )
    const removed = await service.removeChannelPlacements(channelId)
    return new StepResponse(removed, removed)
  },
  putBackPlacements
)
