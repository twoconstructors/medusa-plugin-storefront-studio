import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import {
  localeAddresses,
  toAddresses,
} from "../../modules/storefront-studio/domain/live"
import type { PublishEntryInput } from "../../modules/storefront-studio/service"
import { undoLiveChange } from "./medusa-texts"

/**
 * Also returns the address the entry had, or `null` when it was not live, and
 * those in other languages with what they were before. `previous` is for the step
 * that writes the translations.
 */
export const publishEntryStep = createStep(
  "publish-entry",
  async (
    input: PublishEntryInput,
    { container }
  ) => {
    const service = container.resolve<StorefrontStudioService>(
      STOREFRONT_STUDIO_MODULE
    )
    const { entry, previous } = await service.publishEntry(input)
    return new StepResponse(
      {
        entry,
        previous,
        previous_slug: previous.live.slug,
        locales: localeAddresses(input.content, toAddresses(previous.live)),
      },
      previous
    )
  },
  async (previous, { container }) => {
    if (previous) {
      await undoLiveChange(container, { previous, changes: [] })
    }
  }
)
