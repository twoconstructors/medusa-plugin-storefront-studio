import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"

/** Also returns the id of what was scheduled. Fails when nothing is. */
export const cancelScheduleStep = createStep(
  "cancel-schedule",
  async (id: string, { container }) => {
    const { entry, previous } = await container
      .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
      .cancelSchedule(id)
    return new StepResponse(
      { entry, scheduled_id: previous.scheduled?.id ?? "" },
      previous
    )
  },
  async (previous, { container }) => {
    if (previous) {
      await container
        .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
        .undoSchedule(previous)
    }
  }
)
