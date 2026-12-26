import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import type { SaveDraftInput } from "../../modules/storefront-studio/service"

export const saveDraftStep = createStep(
  "save-draft",
  async (
    input: SaveDraftInput,
    { container }
  ) => {
    const service = container.resolve<StorefrontStudioService>(
      STOREFRONT_STUDIO_MODULE
    )
    const { entry, previous } = await service.saveDraft(input)
    return new StepResponse(entry, previous)
  },
  async (previous, { container }) => {
    if (previous) {
      await container
        .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
        .undoSaveDraft(previous)
    }
  }
)
