import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import { isThere } from "./existing-records"

/**
 * Takes a product that is gone out of what is live. Has no compensation: nothing
 * brings the product back, and a storefront could not show it.
 */
export const removeProductStep = createStep(
  "remove-product",
  async (id: string, { container }) =>
    new StepResponse(
      await container
        .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
        .removeProduct(id, () => isThere(container, { kind: "product", id }))
    )
)
