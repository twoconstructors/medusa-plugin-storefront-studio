import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import {
  ContainerRegistrationKeys,
  SalesChannelWorkflowEvents,
} from "@medusajs/framework/utils"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../modules/storefront-studio"
import { storefrontStudioDeleteChannelEntryWorkflow } from "../workflows/delete-channel-entry"
import { storefrontStudioDeleteRedirectsWorkflow } from "../workflows/delete-redirects"
import { storefrontStudioRemoveChannelPlacementsWorkflow } from "../workflows/remove-channel-placements"

/**
 * A channel that is deleted in Medusa loses its homepage, its own settings, its own
 * menus and its own redirects. Its pages stay. When one of these fails, the others
 * are still done.
 */
export default async function removeChannelContent({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>): Promise<void> {
  const sales_channel_id = data.id
  const failures: unknown[] = []
  const attempt = async <Result>(
    change: () => Promise<Result>
  ): Promise<Result | undefined> => {
    try {
      return await change()
    } catch (error) {
      failures.push(error)
      return undefined
    }
  }
  await attempt(() =>
    storefrontStudioRemoveChannelPlacementsWorkflow(container).run({
      input: { sales_channel_id },
    })
  )
  const service = container.resolve<StorefrontStudioService>(
    STOREFRONT_STUDIO_MODULE
  )
  await attempt(async () => {
    const ids = await service.listChannelRedirectIds(sales_channel_id)
    if (ids.length > 0) {
      await storefrontStudioDeleteRedirectsWorkflow(container).run({
        input: { ids },
      })
    }
  })
  const roles = await attempt(() => service.listOwnRoles(sales_channel_id))
  for (const role of roles ?? []) {
    await attempt(() =>
      storefrontStudioDeleteChannelEntryWorkflow(container).run({
        input: { role, sales_channel_id },
      })
    )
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
