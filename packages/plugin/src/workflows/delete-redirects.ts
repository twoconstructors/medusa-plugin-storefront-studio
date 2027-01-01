import {
  createWorkflow,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { emitEventStep } from "@medusajs/medusa/core-flows"
import { RedirectEvents } from "./events"
import { deleteRedirectsStep } from "./steps/delete-redirects"

export type DeleteRedirectsWorkflowInput = {
  ids: string[]
}

/**
 * Deletes redirects for good, all or none. The plugin runs it too, when the sales
 * channel that they are for is deleted in Medusa.
 */
export const storefrontStudioDeleteRedirectsWorkflow = createWorkflow(
  "storefront-studio-delete-redirects",
  function (input: DeleteRedirectsWorkflowInput) {
    const ids = deleteRedirectsStep(input.ids)
    const data = transform(ids, (deleted) => deleted.map((id) => ({ id })))
    emitEventStep({ eventName: RedirectEvents.DELETED, data })
    return new WorkflowResponse({ ids })
  }
)
