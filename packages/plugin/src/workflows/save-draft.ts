import {
  createWorkflow,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { checkDraftStep } from "./steps/check-draft"
import { findWarningsStep } from "./steps/find-warnings"
import { getEntryStep } from "./steps/get-entry"
import { saveDraftStep } from "./steps/save-draft"

export type SaveDraftWorkflowInput = {
  id: string
  /** The draft's revision that the change is based on. */
  revision: number
  /**
   * The whole draft: `{ title, slug, sales_channel_ids, fields, translations,
   * blocks }`. Without `sales_channel_ids`, it is for all channels.
   */
  content: unknown
  user_id: string | null
}

/** Replaces an entry's draft. What is live stays as it is. */
export const storefrontStudioSaveDraftWorkflow = createWorkflow(
  "storefront-studio-save-draft",
  function (input: SaveDraftWorkflowInput) {
    const current = getEntryStep(input.id)
    const content = checkDraftStep({
      type: current.type,
      content: input.content,
      stored: current.draft,
      based_on: { draft: current.draft, revision: input.revision },
    })
    const entry = saveDraftStep({
      id: input.id,
      revision: input.revision,
      content,
      user_id: input.user_id,
    })
    const warnings = findWarningsStep(entry)
    return new WorkflowResponse({ entry, warnings })
  }
)
