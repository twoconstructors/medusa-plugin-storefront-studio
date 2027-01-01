import {
  createHook,
  createWorkflow,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { checkScheduleStep } from "./steps/check-schedule"
import { getEntryStep } from "./steps/get-entry"
import { scheduleEntryStep } from "./steps/schedule-entry"

export type ScheduleEntryWorkflowInput = {
  id: string
  /**
   * The draft's revision to schedule. Without it, what is scheduled already gets
   * other times, and edits made in the draft since are not in it.
   */
  revision?: number
  /** When it goes live. */
  starts_at: Date | string
  /**
   * When it goes offline again, `null` for never. Without it, the end that there is
   * stays, if it is still to come. That of what is live counts only if it is after
   * the start.
   */
  ends_at?: Date | string | null
  /**
   * The day of `starts_at`, such as `2027-01-31`, where the editor is, for a post
   * that has no date yet. Without it, that is the day in UTC.
   */
  day?: string
  user_id: string | null
}

/**
 * Keeps an entry's draft as it is now, to go live at a time, in place of what was
 * scheduled before. What is live stays until then, and the draft can be changed. It
 * is checked as a publish is, and again when it goes live. The hook `validate` runs
 * before anything is written and stops it with a `MedusaError`.
 */
export const storefrontStudioScheduleEntryWorkflow = createWorkflow(
  "storefront-studio-schedule-entry",
  function (input: ScheduleEntryWorkflowInput) {
    const current = getEntryStep(input.id)
    const checked = checkScheduleStep({
      entry: current,
      revision: input.revision,
      starts_at: input.starts_at,
      ends_at: input.ends_at,
      day: input.day,
    })
    const validate = createHook("validate", {
      id: input.id,
      type: current.type,
      content: checked.content,
      starts_at: input.starts_at,
      ends_at: checked.toSchedule.ends_at,
    })
    const entry = scheduleEntryStep(
      transform({ input, checked }, ({ input, checked }) => ({
        ...checked.toSchedule,
        id: input.id,
        starts_at: input.starts_at,
        starts_on: input.day ?? null,
        user_id: input.user_id,
      }))
    )
    return new WorkflowResponse({ entry }, { hooks: [validate] })
  }
)
