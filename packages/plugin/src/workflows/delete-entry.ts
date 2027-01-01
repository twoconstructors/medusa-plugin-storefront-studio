import {
  createWorkflow,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { emitEventStep } from "@medusajs/medusa/core-flows"
import { EntryEvents } from "./events"
import { deleteEntryStep } from "./steps/delete-entry"

export type DeleteEntryWorkflowInput = {
  id: string
}

/**
 * Deletes an entry with its draft and its history, also when it is live. This
 * is permanent: a workflow that runs this one and fails later cannot undo it.
 */
export const storefrontStudioDeleteEntryWorkflow = createWorkflow(
  "storefront-studio-delete-entry",
  function (input: DeleteEntryWorkflowInput) {
    const deleted = deleteEntryStep(input.id)
    const data = transform({ input, deleted }, ({ input, deleted }) => ({
      id: input.id,
      ...deleted,
    }))
    emitEventStep({ eventName: EntryEvents.DELETED, data })
    return new WorkflowResponse({ id: input.id })
  }
)
