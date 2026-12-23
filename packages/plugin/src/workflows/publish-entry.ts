import {
  createHook,
  createWorkflow,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { emitEventStep } from "@medusajs/medusa/core-flows"
import { EntryEvents } from "./events"
import { checkPublishStep } from "./steps/check-publish"
import { getEntryStep } from "./steps/get-entry"
import { publishEntryStep } from "./steps/publish-entry"

export type PublishEntryWorkflowInput = {
  id: string
  /** The draft's revision to publish. */
  revision: number
  user_id: string | null
}

/**
 * Makes an entry's draft live and adds it to the history. The hook `validate`
 * runs before anything is written and stops the publish with a `MedusaError`.
 */
export const storefrontStudioPublishEntryWorkflow = createWorkflow(
  "storefront-studio-publish-entry",
  function (input: PublishEntryWorkflowInput) {
    const current = getEntryStep(input.id)
    const content = checkPublishStep({
      entry: current,
      revision: input.revision,
    })
    const validate = createHook("validate", {
      id: input.id,
      type: current.type,
      content,
    })
    const published = publishEntryStep({
      id: input.id,
      revision: input.revision,
      content,
      user_id: input.user_id,
    })
    const data = transform(published, ({ entry, previous_slug, locales }) => {
      const { id, type, draft } = entry
      return {
        id,
        type,
        slug: draft.slug,
        ...(previous_slug !== null &&
          previous_slug !== draft.slug && { previous_slug }),
        locales,
      }
    })
    emitEventStep({ eventName: EntryEvents.PUBLISHED, data })
    return new WorkflowResponse(
      { entry: published.entry },
      { hooks: [validate] }
    )
  }
)
