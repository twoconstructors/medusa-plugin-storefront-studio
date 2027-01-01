import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"

/** Returns the ids of those that it deleted. Fails when there is none with an id. */
export const deleteRedirectsStep = createStep(
  "delete-redirects",
  async (ids: string[], { container }) => {
    const deleted = await container
      .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
      .deleteRedirects(ids)
    return new StepResponse(
      deleted.map(({ id }) => id),
      deleted
    )
  },
  async (previous, { container }) => {
    if (previous) {
      await container
        .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
        .undoRedirectChange({ left: [], previous })
    }
  }
)
