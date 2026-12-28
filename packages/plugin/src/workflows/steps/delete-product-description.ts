import { MedusaError } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import { deleteWithTexts } from "./medusa-texts"
import { existingProducts } from "./unknown-products"

/**
 * Deletes the description of a product that is gone, and returns what an event has
 * of it. `null` when there is none, or when the product is there, for example
 * because it was restored since. Has no compensation, because deleting is
 * permanent.
 */
export const deleteProductDescriptionStep = createStep(
  "delete-product-description",
  async (productId: string, { container }) => {
    const service = container.resolve<StorefrontStudioService>(
      STOREFRONT_STUDIO_MODULE
    )
    const find = async () => await service.findRecordEntryId("product", productId)
    const isThere = async () =>
      (await existingProducts(container, [productId])).has(productId)
    const id = await find()
    if (id === undefined || (await isThere())) {
      return new StepResponse(null)
    }
    let isRestored = false
    try {
      const deleted = await deleteWithTexts(container, id, (removeTexts) =>
        service.deleteEntry(id, async (state) => {
          // Again, because this can have waited for its turn and for the lock.
          isRestored = await isThere()
          if (isRestored) {
            throw new MedusaError(
              MedusaError.Types.NOT_ALLOWED,
              `The product "${productId}" is there again.`
            )
          }
          await removeTexts(state)
        })
      )
      return new StepResponse({ id, ...deleted })
    } catch (error) {
      if (isRestored) {
        return new StepResponse(null)
      }
      // Someone else has just deleted it, such as a create that is undone.
      if (
        MedusaError.isMedusaError(error) &&
        error.type === MedusaError.Types.NOT_FOUND &&
        (await find()) === undefined
      ) {
        return new StepResponse(null)
      }
      throw error
    }
  }
)
