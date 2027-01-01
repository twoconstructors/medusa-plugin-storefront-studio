import {
  createHook,
  createWorkflow,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { emitEventStep } from "@medusajs/medusa/core-flows"
import { pickRecordIds } from "../definitions"
import { EntryEvents } from "./events"
import { checkPublishStep } from "./steps/check-publish"
import { getEntryStep } from "./steps/get-entry"
import { publishEntryStep } from "./steps/publish-entry"
import { publishTranslationsStep } from "./steps/publish-translations"

export type PublishEntryWorkflowInput = {
  id: string
  /** The draft's revision to publish. */
  revision: number
  user_id: string | null
  /**
   * The day, such as `2027-01-31`, where the publish is made: what gets the day of
   * its first publish gets this one. Without it, that is the day in UTC.
   */
  today?: string
}

/**
 * Makes an entry's draft live, with its translations, and adds it to the history.
 * A text that was edited in Medusa is not overwritten, unless the draft names it
 * in `replaces`. The hook `validate` runs before anything is written and stops
 * the publish with a `MedusaError`.
 */
export const storefrontStudioPublishEntryWorkflow = createWorkflow(
  "storefront-studio-publish-entry",
  function (input: PublishEntryWorkflowInput) {
    const current = getEntryStep(input.id)
    const content = checkPublishStep({
      entry: current,
      revision: input.revision,
      today: input.today,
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
    publishTranslationsStep(published.previous)
    const data = transform(published, ({ entry, previous_slug, locales }) => {
      const { id, type, draft } = entry
      return {
        id,
        type,
        ...pickRecordIds(entry),
        // As the live entry has it: one that describes a record has none.
        slug: draft.slug === "" ? null : draft.slug,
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
