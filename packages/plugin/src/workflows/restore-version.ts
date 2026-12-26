import {
  createWorkflow,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { checkDraftStep } from "./steps/check-draft"
import { findWarningsStep } from "./steps/find-warnings"
import { getEntryStep } from "./steps/get-entry"
import { getVersionContentStep } from "./steps/get-version-content"
import { saveDraftStep } from "./steps/save-draft"

export type RestoreVersionWorkflowInput = {
  id: string
  /** The published version's number. */
  number: number
  /** The revision of the draft that the version replaces. */
  revision: number
  user_id: string | null
}

/**
 * Saves a published version as the draft. What is live stays as it is. What the
 * version has and its definition no longer allows is kept, with a warning.
 */
export const storefrontStudioRestoreVersionWorkflow = createWorkflow(
  "storefront-studio-restore-version",
  function (input: RestoreVersionWorkflowInput) {
    const current = getEntryStep(input.id)
    const version = getVersionContentStep({
      id: input.id,
      number: input.number,
    })
    const content = checkDraftStep({
      type: current.type,
      content: version,
      stored: version,
      based_on: { draft: current.draft, revision: input.revision },
    })
    const entry = saveDraftStep({
      id: input.id,
      revision: input.revision,
      content,
      restored: version.blocks,
      user_id: input.user_id,
    })
    const warnings = findWarningsStep(entry)
    return new WorkflowResponse({ entry, warnings })
  }
)
