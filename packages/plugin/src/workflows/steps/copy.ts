import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"

type CopyInput = {
  type: string
  copy_default: boolean
  /** The id of another entry of the type. */
  copy_from: string | null
}

/**
 * The draft that a new entry of a type with a role starts from: that of the default
 * one, or of the one that is named. `null` when none is wanted, or when there is
 * nothing to copy. Does not look whether there is an entry already: only the create
 * can tell, under its lock.
 */
export const copyStep = createStep(
  "copy",
  async ({ type, copy_default, copy_from }: CopyInput, { container }) => {
    const service = container.resolve<StorefrontStudioService>(
      STOREFRONT_STUDIO_MODULE
    )
    const copy = copy_default
      ? await service.copyDefault(type)
      : copy_from !== null
        ? await service.copyOther(type, copy_from)
        : undefined
    return new StepResponse(copy ?? null)
  }
)
