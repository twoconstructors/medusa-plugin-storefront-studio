import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import { InvalidContentError } from "../../modules/storefront-studio/domain/errors"
import { checkTimes } from "../../modules/storefront-studio/domain/schedule"

export const changeEndStep = createStep(
  "change-end",
  async (
    { id, ends_at }: { id: string; ends_at: Date | string | null },
    { container }
  ) => {
    const errors = checkTimes({ ends_at })
    if (errors.length > 0) {
      throw new InvalidContentError(errors)
    }
    const { entry, previous } = await container
      .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
      .changeEnd(id, ends_at)
    return new StepResponse(entry, previous)
  },
  async (previous, { container }) => {
    if (previous) {
      await container
        .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
        .undoChangeEnd(previous)
    }
  }
)
