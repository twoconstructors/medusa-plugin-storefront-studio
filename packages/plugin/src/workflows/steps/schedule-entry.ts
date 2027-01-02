import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import type { ScheduleEntryInput } from "../../modules/storefront-studio/domain/schedule"

export const scheduleEntryStep = createStep(
  "schedule-entry",
  async (input: ScheduleEntryInput, { container }) => {
    const { entry, previous } = await container
      .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
      .scheduleEntry(input)
    return new StepResponse(entry, previous)
  },
  async (previous, { container }) => {
    if (previous) {
      await container
        .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
        .undoSchedule(previous)
    }
  }
)
