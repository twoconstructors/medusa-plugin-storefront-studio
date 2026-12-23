import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { withoutReplaces } from "../../definitions"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"

/** The content of a published version, in the form of a new draft's. */
export const getVersionContentStep = createStep(
  "get-version-content",
  async (input: { id: string; number: number }, { container }) => {
    const { title, slug, sales_channel_ids, fields, translations, blocks } =
      await container
        .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
        .retrieveVersion(input.id, input.number)
    return new StepResponse(
      withoutReplaces({
        title,
        slug,
        sales_channel_ids,
        fields,
        translations,
        blocks,
      })
    )
  }
)
