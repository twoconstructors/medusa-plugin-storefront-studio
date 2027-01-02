import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"

/**
 * Returns the ids of those that it deleted. Fails when there is none with an id. Has
 * no compensation, because deleting is permanent: nothing of a message may be kept to
 * put it back.
 */
export const deleteFormMessagesStep = createStep(
  "delete-form-messages",
  async (ids: string[], { container }) =>
    new StepResponse(
      await container
        .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
        .deleteFormMessages(ids)
    )
)
