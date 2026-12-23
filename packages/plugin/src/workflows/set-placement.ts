import {
  createWorkflow,
  transform,
  when,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { emitEventStep } from "@medusajs/medusa/core-flows"
import { PlacementEvents } from "./events"
import { checkChannelStep } from "./steps/check-channel"
import { setPlacementStep } from "./steps/set-placement"

export type SetPlacementWorkflowInput = {
  /** Such as `homepage`. */
  role: string
  /** `null` for the default: every channel without a placement of its own. */
  sales_channel_id: string | null
  /** An entry that is live in the channel, or in all for the default. */
  entry_id: string
}

/**
 * Uses an entry in a role, at once, in place of the one that was used there.
 * When that is the same one, there is no event.
 */
export const storefrontStudioSetPlacementWorkflow = createWorkflow(
  "storefront-studio-set-placement",
  function (input: SetPlacementWorkflowInput) {
    checkChannelStep({ sales_channel_id: input.sales_channel_id })
    const result = setPlacementStep({
      role: input.role,
      sales_channel_id: input.sales_channel_id,
      entry_id: input.entry_id,
    })
    when(
      result,
      ({ placement, previous_entry_id }) =>
        placement.entry_id !== previous_entry_id
    ).then(() => {
      const data = transform(result, ({ placement, previous_entry_id }) => ({
        role: placement.role,
        sales_channel_id: placement.sales_channel_id,
        entry_id: placement.entry_id,
        previous_entry_id,
      }))
      emitEventStep({ eventName: PlacementEvents.CHANGED, data })
    })
    return new WorkflowResponse({ placement: result.placement })
  }
)
