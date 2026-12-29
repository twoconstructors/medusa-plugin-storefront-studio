import {
  createWorkflow,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { emitEventStep } from "@medusajs/medusa/core-flows"
import { EntryEvents } from "./events"
import { deleteChannelEntryStep } from "./steps/delete-channel-entry"

export type DeleteChannelEntryWorkflowInput = {
  /**
   * One whose placements are made with their entries, such as `settings`. Any other
   * is refused.
   */
  role: string
  sales_channel_id: string
}

/**
 * Deletes the entry that a sales channel had of its own in a role, such as its
 * settings, with its draft, its history, its translations, its uses of images and
 * its placement. The plugin runs it for each channel that is deleted in Medusa. It
 * does nothing while the channel is there, so it can be run again for an entry that
 * was left over. This is permanent.
 */
export const storefrontStudioDeleteChannelEntryWorkflow = createWorkflow(
  "storefront-studio-delete-channel-entry",
  function (input: DeleteChannelEntryWorkflowInput) {
    const deleted = deleteChannelEntryStep({
      role: input.role,
      sales_channel_id: input.sales_channel_id,
    })
    // No event for an empty list.
    const data = transform(deleted, (entry) => (entry ? [entry] : []))
    emitEventStep({ eventName: EntryEvents.DELETED, data })
    return new WorkflowResponse({ deleted })
  }
)
