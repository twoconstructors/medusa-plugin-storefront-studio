import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import type { CreateEntryInput } from "../../modules/storefront-studio/service"
import { deleteWithTexts } from "./medusa-texts"

/** The compensation leaves an entry alone that was there before. */
export const createEntryStep = createStep(
  "create-entry",
  async (input: CreateEntryInput, { container }) => {
    const service = container.resolve<StorefrontStudioService>(
      STOREFRONT_STUDIO_MODULE
    )
    const { entry, is_new } = await service.createEntry(input)
    return new StepResponse(entry, is_new ? entry.id : null)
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
