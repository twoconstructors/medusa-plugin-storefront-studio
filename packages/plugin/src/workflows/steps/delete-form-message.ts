import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import { formMessageNotFound } from "../../modules/storefront-studio/domain/form-messages"

/**
 * Has no compensation, because deleting is permanent: nothing of a message may be
 * kept to put it back.
 */
export const deleteFormMessageStep = createStep(
  "delete-form-message",
  async (id: string, { container }) => {
    const isDeleted = await container
      .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
      .deleteFormMessage(id)
    if (!isDeleted) {
      throw formMessageNotFound(id)
    }
    return new StepResponse(id)
  }
)
