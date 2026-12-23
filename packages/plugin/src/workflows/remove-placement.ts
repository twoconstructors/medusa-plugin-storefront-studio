import {
  createWorkflow,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { emitEventStep } from "@medusajs/medusa/core-flows"
import { PlacementEvents } from "./events"
import { removePlacementStep } from "./steps/remove-placement"
import { removedPlacementData } from "./steps/removed-placement-data"

export type RemovePlacementWorkflowInput = {
  id: string
}

/**
 * Removes a sales channel's own placement, so that the default takes over. The
 * default itself can only be replaced.
 */
export const storefrontStudioRemovePlacementWorkflow = createWorkflow(
  "storefront-studio-remove-placement",
  function (input: RemovePlacementWorkflowInput) {
    const removed = removePlacementStep(input.id)
    const data = transform(removed, removedPlacementData)
    emitEventStep({ eventName: PlacementEvents.CHANGED, data })
    return new WorkflowResponse({ id: input.id })
  }
)
