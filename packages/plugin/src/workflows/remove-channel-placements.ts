import {
  createWorkflow,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { emitEventStep } from "@medusajs/medusa/core-flows"
import { PlacementEvents } from "./events"
import { removeChannelPlacementsStep } from "./steps/remove-channel-placements"
import { removedPlacementData } from "./steps/removed-placement-data"

export type RemoveChannelPlacementsWorkflowInput = {
  sales_channel_id: string
}

/**
 * Removes every placement of a sales channel's own, with an event for each, except
 * one that is made and deleted with its entry, such as that of its settings. The
 * plugin runs it when a channel is deleted in Medusa.
 */
export const storefrontStudioRemoveChannelPlacementsWorkflow = createWorkflow(
  "storefront-studio-remove-channel-placements",
  function (input: RemoveChannelPlacementsWorkflowInput) {
    const removed = removeChannelPlacementsStep(input.sales_channel_id)
    const data = transform(removed, (placements) =>
      placements.map(removedPlacementData)
    )
    emitEventStep({ eventName: PlacementEvents.CHANGED, data })
    return new WorkflowResponse({ removed })
  }
)
