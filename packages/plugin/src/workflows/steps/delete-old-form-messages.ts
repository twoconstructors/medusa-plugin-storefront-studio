import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"

/**
 * Has no compensation, because deleting is permanent: nothing of a message may be
 * kept to put it back.
 */
export const deleteOldFormMessagesStep = createStep(
  "delete-old-form-messages",
  async ({ limit }: { limit: number }, { container }) =>
    new StepResponse(
      await container
        .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
        .deleteOldFormMessages(limit)
    )
)
