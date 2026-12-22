import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"

/** The content of a copy: its blocks have no ids yet, and its slug is free. */
export const copyContentStep = createStep(
  "copy-content",
  async (id: string, { container }) => {
    const service = container.resolve<StorefrontStudioService>(
      STOREFRONT_STUDIO_MODULE
    )
    return new StepResponse(await service.copyContent(id))
  }
)
