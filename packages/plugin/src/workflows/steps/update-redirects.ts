import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import type { RedirectChange } from "../../modules/storefront-studio/domain/redirects"

/** They were checked, but not against the redirects that there are. */
export const updateRedirectsStep = createStep(
  "update-redirects",
  async (changes: RedirectChange[], { container }) => {
    const { redirects, previous } = await container
      .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
      .updateRedirects(changes)
    return new StepResponse(redirects, { left: redirects, previous })
  },
  async (change, { container }) => {
    if (change) {
      await container
        .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
        .undoRedirectChange(change)
    }
  }
)
