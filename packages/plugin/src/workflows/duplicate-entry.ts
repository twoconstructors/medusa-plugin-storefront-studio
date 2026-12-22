import {
  createWorkflow,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { copyContentStep } from "./steps/copy-content"
import { createEntryStep } from "./steps/create-entry"

export type DuplicateEntryWorkflowInput = {
  id: string
  user_id: string | null
}

/** Creates an entry from another one's draft. The copy is not live. */
export const storefrontStudioDuplicateEntryWorkflow = createWorkflow(
  "storefront-studio-duplicate-entry",
  function (input: DuplicateEntryWorkflowInput) {
    const copy = copyContentStep(input.id)
    const entry = createEntryStep({
      type: copy.type,
      content: copy.content,
      user_id: input.user_id,
    })
    return new WorkflowResponse({ entry })
  }
)
