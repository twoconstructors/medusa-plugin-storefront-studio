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
  /** The draft's revision to publish. Not looked at with `scheduled_id`. */
  revision: number
  user_id: string | null
  /**
   * The day, such as `2027-01-31`, where the publish is made: what gets the day of
   * its first publish gets this one. Without it, that is the day in UTC.
   */
  today?: string
  /**
   * When the entry goes offline again, `null` for never. Without it, a time that is
   * still to come stays as it is.
   */
  ends_at?: Date | string | null
  /**
   * The id of what is scheduled, to make that live in place of the draft, with the
   * end that it was scheduled with. Fails when it was changed or cancelled.
   */
  scheduled_id?: string
}

/**
 * Makes an entry's draft live, with its translations, and adds it to the history.
 * What was scheduled is taken away.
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
      scheduled_id: input.scheduled_id,
      today: input.today,
      ends_at: input.ends_at,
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
      scheduled_id: input.scheduled_id,
      ends_at: input.ends_at,
    })
    publishTranslationsStep(published.previous)
    const data = transform({ published, content }, ({ published, content }) => {
      const { entry, previous_slug, locales } = published
      const { id, type } = entry
      // Not the draft's, which can have changed since a schedule.
      const { slug } = content
      return {
        id,
        type,
        ...pickRecordIds(entry),
        // As the live entry has it: one that describes a record has none.
        slug: slug === "" ? null : slug,
        ...(previous_slug !== null &&
          previous_slug !== slug && { previous_slug }),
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
