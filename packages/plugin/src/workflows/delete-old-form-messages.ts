import {
  createWorkflow,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { deleteOldFormMessagesStep } from "./steps/delete-old-form-messages"

export type DeleteOldFormMessagesWorkflowInput = {
  /** The most messages to delete in this run, the oldest first. */
  limit: number
}

/**
 * Deletes messages that are older than the option `forms.keepDays`, and nothing
 * without it. Returns how many. This is permanent: a workflow that runs this one and
 * fails later cannot undo it.
 */
export const storefrontStudioDeleteOldFormMessagesWorkflow = createWorkflow(
  "storefront-studio-delete-old-form-messages",
  function (input: DeleteOldFormMessagesWorkflowInput) {
    return new WorkflowResponse({ deleted: deleteOldFormMessagesStep(input) })
  }
)
