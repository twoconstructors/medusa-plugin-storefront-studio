import {
  createWorkflow,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { storefrontStudioDeleteRecordEntryWorkflow } from "./delete-record-entry"

export type DeleteProductDescriptionWorkflowInput = {
  product_id: string
}

/** `storefrontStudioDeleteRecordEntryWorkflow` for a product. */
export const storefrontStudioDeleteProductDescriptionWorkflow = createWorkflow(
  "storefront-studio-delete-product-description",
  function (input: DeleteProductDescriptionWorkflowInput) {
    const { deleted } = storefrontStudioDeleteRecordEntryWorkflow.runAsStep({
      input: { type: "product", record_id: input.product_id },
    })
    return new WorkflowResponse({ deleted })
  }
)
