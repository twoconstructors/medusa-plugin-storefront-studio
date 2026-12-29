import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import type { NewFormMessage } from "../../modules/storefront-studio/form-messages"

/** Stores a message that was checked, and returns its id. */
export const addFormMessageStep = createStep(
  "add-form-message",
  async (message: NewFormMessage, { container }) => {
    const id = await container
      .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
      .addFormMessage(message)
    return new StepResponse(id, id)
  },
  async (id, { container }) => {
    if (id) {
      await container
        .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
        .deleteFormMessage(id)
    }
  }
)
