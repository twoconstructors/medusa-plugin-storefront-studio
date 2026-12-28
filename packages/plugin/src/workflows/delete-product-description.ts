import {
  createWorkflow,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { emitEventStep } from "@medusajs/medusa/core-flows"
import { EntryEvents } from "./events"
import { deleteProductDescriptionStep } from "./steps/delete-product-description"

export type DeleteProductDescriptionWorkflowInput = {
  product_id: string
}

/**
 * Deletes the description of a product that was deleted in Medusa, with its draft,
 * its history, its translations and its uses of images. The plugin runs it for
 * each deleted product. It does nothing while the product is there, so it can be
 * run again for one whose description was left over. This is permanent.
 */
export const storefrontStudioDeleteProductDescriptionWorkflow = createWorkflow(
  "storefront-studio-delete-product-description",
  function (input: DeleteProductDescriptionWorkflowInput) {
    const deleted = deleteProductDescriptionStep(input.product_id)
    // No event for an empty list.
    const data = transform(deleted, (entry) => (entry ? [entry] : []))
    emitEventStep({ eventName: EntryEvents.DELETED, data })
    return new WorkflowResponse({ deleted })
  }
)
