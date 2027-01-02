import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import { wholeAddress } from "../../modules/storefront-studio/domain/redirects"
import type { RedirectFile } from "./read-redirect-file"
import { channelsNotThere } from "./unknown-channels"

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
    const channelIds = redirects.flatMap(
      ({ sales_channel_id }) => sales_channel_id ?? []
    )
    const gone = new Set<string | null>(
      await channelsNotThere(container, [...new Set(channelIds)])
    )
    const { previous, ...done } = await container
      .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
      .importRedirects(
        redirects.filter(({ sales_channel_id }) => !gone.has(sales_channel_id)),
        [
          ...left_out,
          ...redirects
            .filter(({ sales_channel_id }) => gone.has(sales_channel_id))
            .map((redirect) => ({
              line: redirect.line,
              path: wholeAddress(redirect),
              code: "unknown_channel" as const,
              with_line: null,
            })),
        ]
      )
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
