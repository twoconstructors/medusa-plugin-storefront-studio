import {
  createWorkflow,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { removeProductStep } from "./steps/remove-product"

export type RemoveProductWorkflowInput = {
  /** The id that the product had in Medusa. */
  product_id: string
}

/**
 * Takes a product that was deleted in Medusa out of the live content that shows it,
 * and returns the ids of the entries that had it. Drafts and versions keep it, and a
 * save warns about it. The plugin runs it for each product that is deleted. It does
 * nothing while the product is there, so it can be run again for what was left over.
 */
export const storefrontStudioRemoveProductWorkflow = createWorkflow(
  "storefront-studio-remove-product",
  function (input: RemoveProductWorkflowInput) {
    const entry_ids = removeProductStep(input.product_id)
    return new WorkflowResponse({ entry_ids })
  }
)
