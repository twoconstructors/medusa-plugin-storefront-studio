import {
  createWorkflow,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { deleteFormMessageStep } from "./steps/delete-form-message"

export type DeleteFormMessageWorkflowInput = {
  id: string
}

/**
 * Deletes what a visitor sent through a contact form. This is permanent: a workflow
 * that runs this one and fails later cannot undo it.
 */
export const storefrontStudioDeleteFormMessageWorkflow = createWorkflow(
  "storefront-studio-delete-form-message",
  function (input: DeleteFormMessageWorkflowInput) {
    return new WorkflowResponse({ id: deleteFormMessageStep(input.id) })
  }
)
