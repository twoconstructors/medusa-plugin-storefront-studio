import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import { putBackPlacements } from "./put-back-placements"

/** Returns the placement that was removed. */
export const removePlacementStep = createStep(
  "remove-placement",
  async (id: string, { container }) => {
    const service = container.resolve<StorefrontStudioService>(
      STOREFRONT_STUDIO_MODULE
    )
    const removed = await service.deletePlacement(id)
    return new StepResponse(removed, [removed])
  },
  putBackPlacements
)
