import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"

/** Fails when there is no entry with the id. */
export const getEntryStep = createStep(
  "get-entry",
  async (id: string, { container }) => {
    const service = container.resolve<StorefrontStudioService>(
      STOREFRONT_STUDIO_MODULE
    )
    return new StepResponse(await service.retrieveEntry(id))
  }
)
