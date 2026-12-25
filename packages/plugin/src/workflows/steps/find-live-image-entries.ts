import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"

/**
 * The entries that are live with an image. Runs after the image is saved: one
 * that goes live later has the new texts, and sends an event of its own.
 */
export const findLiveImageEntriesStep = createStep(
  "find-live-image-entries",
  async (id: string, { container }) =>
    new StepResponse(
      await container
        .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
        .findLiveImageEntries(id)
    )
)
