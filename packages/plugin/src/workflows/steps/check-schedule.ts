import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import type {
  Draft,
  EntryWith,
} from "../../modules/storefront-studio/domain/entries"
import { RevisionConflictError } from "../../modules/storefront-studio/domain/errors"
import {
  checkTimes,
  nothingScheduled,
  type ScheduleEntryInput,
} from "../../modules/storefront-studio/domain/schedule"
import { checkToPublish } from "./check-publish"

/**
 * Checks what is to go live at a time as a publish does, which checks it again then.
 * Returns what to schedule, and as `content` what would go live now.
 */
export const checkScheduleStep = createStep(
  "check-schedule",
  async (
    {
      entry,
      revision,
      starts_at,
      ends_at,
      day,
    }: {
      entry: EntryWith<Draft>
      revision?: number
      starts_at: Date | string
      ends_at?: Date | string | null
      day?: string
    },
    { container }
  ) => {
    const { id, scheduled } = entry
    if (revision !== undefined && entry.draft.revision !== revision) {
      throw new RevisionConflictError(entry.draft, "scheduled")
    }
    const changed = revision === undefined ? scheduled : null
    if (revision === undefined && !changed) {
      throw nothingScheduled(id)
    }
    const source = changed
      ? await container
          .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
          .retrieveScheduled(id, changed.id)
      : entry.draft
    const end = ends_at === undefined ? endToKeep(entry, starts_at) : ends_at
    const content = await checkToPublish(
      container,
      { ...entry, draft: source },
      day,
      checkTimes({ starts_at, ends_at: end })
    )
    const { title, slug, sales_channel_ids, fields, translations, blocks } =
      source
    const toSchedule: Pick<
      ScheduleEntryInput,
      "content" | "revision" | "scheduled_id" | "ends_at"
    > = {
      // As it was saved: what a publish adds to it is added when it goes live.
      content: { title, slug, sales_channel_ids, fields, translations, blocks },
      revision: source.revision,
      scheduled_id: changed?.id ?? null,
      ends_at: end,
    }
    return new StepResponse({ content, toSchedule })
  }
)

/**
 * The end of what is scheduled already, if it is still to come, or else that of what
 * is live, unless that comes before the new start: then it is only about what is live
 * until there.
 */
function endToKeep(
  { scheduled, ends_at }: EntryWith<Draft>,
  startsAt: Date | string
): string | null {
  if (scheduled) {
    return scheduled.ends_at !== null && new Date(scheduled.ends_at) > new Date()
      ? scheduled.ends_at
      : null
  }
  return ends_at !== null && new Date(ends_at) > new Date(startsAt)
    ? ends_at
    : null
}
