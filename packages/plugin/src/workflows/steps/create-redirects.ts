import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import type { NewRedirect } from "../../modules/storefront-studio/domain/redirects"

/** They were checked, but not against the redirects that there are. */
export const createRedirectsStep = createStep(
  "create-redirects",
  async (input: NewRedirect[], { container }) => {
    const redirects = await container
      .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
      .createRedirects(input)
    return new StepResponse(redirects, { left: redirects, previous: [] })
  },
  async (change, { container }) => {
    if (change) {
      await container
        .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
        .undoRedirectChange(change)
    }
  }
)
