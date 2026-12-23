import {
  createWorkflow,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { checkDraftStep } from "./steps/check-draft"
import { createEntryStep } from "./steps/create-entry"
import { findWarningsStep } from "./steps/find-warnings"

export type CreateEntryWorkflowInput = {
  /** Such as `page`. */
  type: string
  /**
   * `{ title, slug, sales_channel_ids, fields, translations, blocks }`. What is
   * left out is stored empty, and without `sales_channel_ids` it is for all
   * channels.
   */
  content: unknown
  user_id: string | null
}

/** Creates an entry with a draft. It is not live until it is published. */
export const storefrontStudioCreateEntryWorkflow = createWorkflow(
  "storefront-studio-create-entry",
  function (input: CreateEntryWorkflowInput) {
    const content = checkDraftStep({ type: input.type, content: input.content })
    const entry = createEntryStep({
      type: input.type,
      content,
      user_id: input.user_id,
    })
    const warnings = findWarningsStep(entry)
    return new WorkflowResponse({ entry, warnings })
  }
)
