import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { SalesChannelWorkflowEvents } from "@medusajs/framework/utils"
import { storefrontStudioRemoveChannelPlacementsWorkflow } from "../workflows/remove-channel-placements"

/** A channel that is deleted in Medusa loses its homepage. Its pages stay. */
export default async function removeChannelPlacements({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>): Promise<void> {
  await storefrontStudioRemoveChannelPlacementsWorkflow(container).run({
    input: { sales_channel_id: data.id },
  })
}

export const config: SubscriberConfig = {
  event: SalesChannelWorkflowEvents.DELETED,
  context: { subscriberId: "storefront-studio-sales-channel-deleted" },
}
