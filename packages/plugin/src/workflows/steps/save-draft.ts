import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import type { DraftContent } from "../../definitions"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"

export const saveDraftStep = createStep(
  "save-draft",
  async (
    input: {
      id: string
      revision: number
      content: DraftContent
      user_id: string | null
    },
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
