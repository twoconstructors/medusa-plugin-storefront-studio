import {
  createWorkflow,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { deleteFormMessagesStep } from "./steps/delete-form-messages"

export type DeleteFormMessagesWorkflowInput = {
  ids: string[]
}

/**
 * Deletes what visitors sent through contact forms, all or none. This is permanent: a
 * workflow that runs this one and fails later cannot undo it.
 */
export const storefrontStudioDeleteFormMessagesWorkflow = createWorkflow(
  "storefront-studio-delete-form-messages",
  function (input: DeleteFormMessagesWorkflowInput) {
    return new WorkflowResponse({ ids: deleteFormMessagesStep(input.ids) })
  }
)
