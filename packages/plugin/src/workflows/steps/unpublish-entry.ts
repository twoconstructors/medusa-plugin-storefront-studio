import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import {
  localeAddresses,
  toAddresses,
} from "../../modules/storefront-studio/live"

/**
 * Also returns the address that is free now, or `null` if it was not live, and
 * those in other languages.
 */
export const unpublishEntryStep = createStep(
  "unpublish-entry",
  async (id: string, { container }) => {
    const service = container.resolve<StorefrontStudioService>(
      STOREFRONT_STUDIO_MODULE
    )
    const { entry, previous } = await service.unpublishEntry(id)
    return new StepResponse(
      {
        entry,
        slug: previous?.live.slug ?? null,
        locales: previous ? localeAddresses(toAddresses(previous.live)) : [],
      },
      previous
    )
  },
  async (previous, { container }) => {
    if (previous) {
      await container
        .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
        .undoLiveChange(previous)
    }
  }
)
