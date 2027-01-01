import {
  createWorkflow,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { changeEndStep } from "./steps/change-end"

export type ChangeEndWorkflowInput = {
  id: string
  /** When the entry goes offline. `null` for never. */
  ends_at: Date | string | null
}

/**
 * Changes when a live entry goes offline, without a publish. What is scheduled has
 * an end of its own, which stays.
 */
export const storefrontStudioChangeEndWorkflow = createWorkflow(
  "storefront-studio-change-end",
  function (input: ChangeEndWorkflowInput) {
    const entry = changeEndStep({ id: input.id, ends_at: input.ends_at })
    return new WorkflowResponse({ entry })
  }
)
