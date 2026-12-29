import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import {
  ContainerRegistrationKeys,
  SalesChannelWorkflowEvents,
} from "@medusajs/framework/utils"
import { rolesOfTypes } from "../modules/storefront-studio/placements"
import { storefrontStudioDeleteChannelEntryWorkflow } from "../workflows/delete-channel-entry"
import { storefrontStudioRemoveChannelPlacementsWorkflow } from "../workflows/remove-channel-placements"

/**
 * A channel that is deleted in Medusa loses its homepage and its own settings. Its
 * pages stay. When one of the two fails, the other is still done.
 */
export default async function removeChannelContent({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>): Promise<void> {
  const sales_channel_id = data.id
  const changes = [
    async () =>
      await storefrontStudioRemoveChannelPlacementsWorkflow(container).run({
        input: { sales_channel_id },
      }),
    ...rolesOfTypes().map(
      (role) => async () =>
        await storefrontStudioDeleteChannelEntryWorkflow(container).run({
          input: { role, sales_channel_id },
        })
    ),
  ]
  const failures: unknown[] = []
  for (const change of changes) {
    try {
      await change()
    } catch (error) {
      failures.push(error)
    }
  }
  if (failures.length > 0) {
    // Medusa logs the error without the channel.
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .error(
        `The sales channel "${sales_channel_id}" was deleted, but not all that it had of its own could be deleted.`
      )
    throw failures[0]
  }
}

export const config: SubscriberConfig = {
  event: SalesChannelWorkflowEvents.DELETED,
  context: { subscriberId: "storefront-studio-sales-channel-deleted" },
}
