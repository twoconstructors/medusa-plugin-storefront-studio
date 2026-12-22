import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"

/**
 * Has no compensation, because deleting is permanent: a workflow does what can
 * fail before this step.
 */
export const deleteEntryStep = createStep(
  "delete-entry",
  async (id: string, { container }) => {
    const service = container.resolve<StorefrontStudioService>(
      STOREFRONT_STUDIO_MODULE
    )
    return new StepResponse(await service.deleteEntry(id))
  }
)
