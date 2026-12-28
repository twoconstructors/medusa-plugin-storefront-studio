import {
  createWorkflow,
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
    const { type, product_id, slug, locales } = deleteEntryStep(input.id)
    emitEventStep({
      eventName: EntryEvents.DELETED,
      data: { id: input.id, type, product_id, slug, locales },
    })
    return new WorkflowResponse({ id: input.id })
  }
)
