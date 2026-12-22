import {
  createWorkflow,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { checkDraftStep } from "./steps/check-draft"
import { checkSlugStep } from "./steps/check-slug"
import { createEntryStep } from "./steps/create-entry"

export type CreateEntryWorkflowInput = {
  /** Such as `page`. */
  type: string
  /** `{ title, slug, fields, blocks }`. What is left out is stored empty. */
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
    const warnings = checkSlugStep({
      id: entry.id,
      type: entry.type,
      slug: entry.draft.slug,
    })
    return new WorkflowResponse({ entry, warnings })
  }
)
