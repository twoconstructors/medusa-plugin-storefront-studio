import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"

/** Warns about a slug that another live entry has. A draft may have it. */
export const checkSlugStep = createStep(
  "check-slug",
  async (
    entry: { id: string; type: string; slug: string },
    { container }
  ) => {
    const service = container.resolve<StorefrontStudioService>(
      STOREFRONT_STUDIO_MODULE
    )
    return new StepResponse(await service.checkSlug(entry))
  }
)
