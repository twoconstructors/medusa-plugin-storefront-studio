import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"

/**
 * The draft of the default entry of a type with a role, for a new one of a sales
 * channel's own. `null` when none is wanted, or when there is no default. Does not
 * look whether the channel has an entry already: only the create can tell, under
 * its lock.
 */
export const copyDefaultStep = createStep(
  "copy-default",
  async (
    { type, copy_default }: { type: string; copy_default: boolean },
    { container }
  ) => {
    const service = container.resolve<StorefrontStudioService>(
      STOREFRONT_STUDIO_MODULE
    )
    return new StepResponse(
      copy_default ? ((await service.copyDefault(type)) ?? null) : null
    )
  }
)
