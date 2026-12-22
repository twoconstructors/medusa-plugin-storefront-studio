import {
  createWorkflow,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { checkDraftStep } from "./steps/check-draft"
import { checkSlugStep } from "./steps/check-slug"
import { getEntryStep } from "./steps/get-entry"
import { saveDraftStep } from "./steps/save-draft"

export type SaveDraftWorkflowInput = {
  id: string
  /** The draft's revision that the change is based on. */
  revision: number
  /** `{ title, slug, fields, blocks }`: the whole draft. */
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
    })
    const entry = saveDraftStep({
      id: input.id,
      revision: input.revision,
      content,
      user_id: input.user_id,
    })
    const warnings = checkSlugStep({
      id: entry.id,
      type: entry.type,
      slug: entry.draft.slug,
    })
    return new WorkflowResponse({ entry, warnings })
  }
)
