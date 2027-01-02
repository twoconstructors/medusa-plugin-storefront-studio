import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"

/**
 * The entries that are live with an image, by the table of where images are used.
 * Runs after the image is saved: one that is published later has the new texts,
 * and sends an event of its own. One that comes back because an unpublish or a
 * publish is undone sends none, so it can be missed.
 */
export const findLiveImageEntriesStep = createStep(
  "find-live-image-entries",
  async (id: string, { container }) =>
    new StepResponse(
      await container
        .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
        .listLiveImageEntries(id)
    )
)
