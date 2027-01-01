import {
  createWorkflow,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { cancelScheduleStep } from "./steps/cancel-schedule"

export type CancelScheduleWorkflowInput = {
  /** The entry's. */
  id: string
}

/**
 * Takes away what was to go live at a time. What is live and the draft stay. Fails
 * when nothing is scheduled, as when it has just gone live.
 */
export const storefrontStudioCancelScheduleWorkflow = createWorkflow(
  "storefront-studio-cancel-schedule",
  function (input: CancelScheduleWorkflowInput) {
    return new WorkflowResponse(cancelScheduleStep(input.id))
  }
)
