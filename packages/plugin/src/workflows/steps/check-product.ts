import { MedusaError } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { existingProducts } from "./unknown-products"

export function productNotFound(id: string): MedusaError {
  return new MedusaError(
    MedusaError.Types.NOT_FOUND,
    `There is no product with the id "${id}".`
  )
}

/**
 * Fails when the product of a new entry was deleted meanwhile, for after the entry
 * is stored: whoever deletes the entries of deleted products may have looked for
 * this one before that, and would not look again. `null` is for an entry without a
 * product.
 */
export const checkProductStep = createStep(
  "check-product",
  async (id: string | null, { container }) => {
    if (id !== null && !(await existingProducts(container, [id])).has(id)) {
      throw productNotFound(id)
    }
    return new StepResponse(null)
  }
)
