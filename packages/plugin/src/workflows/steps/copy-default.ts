import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import { InvalidContentError } from "../../modules/storefront-studio/errors"
import { slotOf } from "../../modules/storefront-studio/placements"

type CopyDefaultInput = {
  type: string
  sales_channel_id: string | null
  copy_default: boolean
}

/**
 * The draft of the default entry of a type with a role, for a new one of a sales
 * channel's own. `null` when none is wanted, or when the channel has an entry
 * already, which the create then returns.
 */
export const copyDefaultStep = createStep(
  "copy-default",
  async (
    { type, sales_channel_id, copy_default }: CopyDefaultInput,
    { container }
  ) => {
    const service = container.resolve<StorefrontStudioService>(
      STOREFRONT_STUDIO_MODULE
    )
    const own = slotOf(type, sales_channel_id)
    if (
      !copy_default ||
      !own ||
      (await service.findPlacedEntryId(own)) !== undefined
    ) {
      return new StepResponse(null)
    }
    const content = await service.copyDefault(type)
    if (!content) {
      throw new InvalidContentError([
        {
          path: "copy_default",
          code: "nothing_to_copy",
          message: "There is no default to copy yet.",
        },
      ])
    }
    return new StepResponse(content)
  }
)
