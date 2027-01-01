import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import type { RedirectFile } from "./read-redirect-file"

export const previewRedirectImportStep = createStep(
  "preview-redirect-import",
  async ({ redirects, left_out }: RedirectFile, { container }) =>
    new StepResponse(
      await container
        .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
        .previewRedirectImport(redirects, left_out)
    )
)

/** It looks again at what there is, which can have changed since the preview. */
export const importRedirectsStep = createStep(
  "import-redirects",
  async ({ redirects, left_out }: RedirectFile, { container }) => {
    const { previous, ...done } = await container
      .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
      .importRedirects(redirects, left_out)
    return new StepResponse(done, {
      left: [...done.created, ...done.updated],
      previous,
    })
  },
  async (change, { container }) => {
    if (change) {
      await container
        .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
        .undoRedirectChange(change)
    }
  }
)
