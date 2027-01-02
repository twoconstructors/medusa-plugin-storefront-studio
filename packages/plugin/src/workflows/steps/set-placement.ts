import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import type { PlacementSlot } from "../../modules/storefront-studio/domain/placements"

/** Also returns the entry that was used there, or `null` if there was none. */
export const setPlacementStep = createStep(
  "set-placement",
  async (input: PlacementSlot & { entry_id: string }, { container }) => {
    const service = container.resolve<StorefrontStudioService>(
      STOREFRONT_STUDIO_MODULE
    )
    const { placement, previous } = await service.setPlacement(input)
    return new StepResponse(
      { placement, previous_entry_id: previous.placement?.entry_id ?? null },
      previous
    )
  },
  async (previous, { container }) => {
    if (previous) {
      await container
        .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
        .undoPlacementChange(previous)
    }
  }
)
