import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import {
  MedusaError,
  ProductCategoryWorkflowEvents,
  ProductCollectionWorkflowEvents,
  ProductWorkflowEvents,
  SalesChannelWorkflowEvents,
  TranslationWorkflowEvents,
} from "@medusajs/framework/utils"
import {
  EntryEvents,
  ImageEvents,
  PlacementEvents,
  RedirectEvents,
} from "medusa-plugin-storefront-studio/workflows"

/** In milliseconds. */
const TIMEOUT = 10_000

/**
 * Tells the storefront to ask for all of its content again. Not only for the page
 * that has changed: its title and its address can be in a menu or a link on any
 * other. With several storefronts, call each of them.
 */
export default async function refreshStorefront({
  event: { name },
}: SubscriberArgs<unknown>): Promise<void> {
  const { STOREFRONT_URL: url, REVALIDATE_SECRET: secret } = process.env
  if (!url || !secret) {
    return
  }
  // An error is logged by Medusa, and an event bus with retries tries again. If
  // none succeeds, the storefront shows its old content for an hour at most.
  const answer = await fetch(new URL("/api/revalidate", url), {
    method: "POST",
    headers: { authorization: `Bearer ${secret}` },
    signal: AbortSignal.timeout(TIMEOUT),
  }).catch((error) => {
    throw failure(`The storefront was not reached after "${name}": ${error.message}`)
  })
  if (!answer.ok) {
    throw failure(`The storefront answered ${answer.status} after "${name}"`)
  }
}

const failure = (message: string) =>
  new MedusaError(MedusaError.Types.UNEXPECTED_STATE, message)

export const config: SubscriberConfig = {
  event: [
    ...Object.values(EntryEvents),
    PlacementEvents.CHANGED,
    ImageEvents.UPDATED,
    ...Object.values(RedirectEvents),
    // Links and menus have the names and addresses of these, and leave out what
    // visitors cannot see. Nothing can lead to a new one yet.
    ProductWorkflowEvents.UPDATED,
    ProductWorkflowEvents.DELETED,
    ProductCollectionWorkflowEvents.UPDATED,
    ProductCollectionWorkflowEvents.DELETED,
    ProductCategoryWorkflowEvents.UPDATED,
    ProductCategoryWorkflowEvents.DELETED,
    // Pages and products that were only in it.
    SalesChannelWorkflowEvents.DELETED,
    // From Medusa's own screen: a publish does not send them.
    ...Object.values(TranslationWorkflowEvents),
  ],
  context: { subscriberId: "refresh-storefront" },
}
