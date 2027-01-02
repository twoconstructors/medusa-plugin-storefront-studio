import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import {
  localeAddresses,
  toAddresses,
} from "../../modules/storefront-studio/domain/live"
import { undoLiveChange } from "./medusa-texts"

/**
 * Also returns the address that is free now, or `null` if it was not live, and
 * those in other languages. `previous` is for the step that removes the
 * translations.
 */
export const unpublishEntryStep = createStep(
  "unpublish-entry",
  async (
    { id, is_end }: { id: string; is_end?: boolean },
    { container }
  ) => {
    const service = container.resolve<StorefrontStudioService>(
      STOREFRONT_STUDIO_MODULE
    )
    const { entry, previous } = await service.unpublishEntry(
      id,
      is_end ?? false
    )
    return new StepResponse(
      {
        entry,
        previous,
        slug: previous?.live.slug ?? null,
        locales: previous ? localeAddresses(toAddresses(previous.live)) : [],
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
