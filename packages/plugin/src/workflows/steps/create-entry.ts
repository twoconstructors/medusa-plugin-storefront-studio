import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import type { DraftContent } from "../../definitions"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import { deleteWithTexts } from "./medusa-texts"

export const createEntryStep = createStep(
  "create-entry",
  async (
    input: { type: string; content: DraftContent; user_id: string | null },
    { container }
  ) => {
    const service = container.resolve<StorefrontStudioService>(
      STOREFRONT_STUDIO_MODULE
    )
    const entry = await service.createEntry(input)
    return new StepResponse(entry, entry.id)
  },
  async (id, { container }) => {
    if (id) {
      const service = container.resolve<StorefrontStudioService>(
        STOREFRONT_STUDIO_MODULE
      )
      await deleteWithTexts(container, id, (removeTexts) =>
        service.removeCreatedEntry(id, removeTexts)
      )
    }
  }
)
