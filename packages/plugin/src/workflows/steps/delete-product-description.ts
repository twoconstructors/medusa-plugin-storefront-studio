import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import { deleteEntryOfGone } from "./delete-entry-of-gone"
import { isThere } from "./existing-records"

/**
 * Deletes the description of a product that is gone, and returns what an event has
 * of it. `null` when there is none, or when the product is there. Has no
 * compensation, because deleting is permanent.
 */
export const deleteProductDescriptionStep = createStep(
  "delete-product-description",
  async (productId: string, { container }) => {
    const service = container.resolve<StorefrontStudioService>(
      STOREFRONT_STUDIO_MODULE
    )
    return new StepResponse(
      await deleteEntryOfGone(container, {
        find: async () => await service.findRecordEntryId("product", productId),
        isThere: async () =>
          await isThere(container, { kind: "product", id: productId }),
      })
    )
  }
)
