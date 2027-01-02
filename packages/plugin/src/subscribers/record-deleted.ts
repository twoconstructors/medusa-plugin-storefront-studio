import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import {
  ContainerRegistrationKeys,
  ProductCategoryWorkflowEvents,
  ProductCollectionWorkflowEvents,
  ProductWorkflowEvents,
} from "@medusajs/framework/utils"
import type { RecordKind } from "../definitions"
import { storefrontStudioDeleteRecordEntryWorkflow } from "../workflows/delete-record-entry"
import { storefrontStudioRemoveProductWorkflow } from "../workflows/remove-product"

const KINDS: Record<string, RecordKind> = {
  [ProductWorkflowEvents.DELETED]: "product",
  [ProductCollectionWorkflowEvents.DELETED]: "collection",
  [ProductCategoryWorkflowEvents.DELETED]: "category",
}

/**
 * A product, a collection or a category that is deleted in Medusa loses what
 * describes it, and a product is taken out of the live content that shows it. Medusa
 * sends an event for each, so one that fails does not stop the others.
 */
export default async function deleteRecordEntry({
  event: { name, data },
  container,
}: SubscriberArgs<{ id: string }>): Promise<void> {
  const kind = KINDS[name]
  if (!kind) {
    return
  }
  const failures: unknown[] = []
  /** Medusa logs an error without the record. */
  const attempt = async (change: () => Promise<unknown>, failure: string) => {
    try {
      await change()
    } catch (error) {
      failures.push(error)
      container
        .resolve(ContainerRegistrationKeys.LOGGER)
        .error(`The ${kind} "${data.id}" was deleted, but ${failure}.`)
    }
  }
  await attempt(
    () =>
      storefrontStudioDeleteRecordEntryWorkflow(container).run({
        input: { type: kind, record_id: data.id },
      }),
    `its ${kind === "product" ? "description" : "content"} could not be deleted`
  )
  if (kind === "product") {
    await attempt(
      () =>
        storefrontStudioRemoveProductWorkflow(container).run({
          input: { product_id: data.id },
        }),
      "it could not be taken out of all live content"
    )
  }
  if (failures.length > 0) {
    throw failures[0]
  }
}

export const config: SubscriberConfig = {
  event: Object.keys(KINDS),
  context: { subscriberId: "storefront-studio-record-deleted" },
}
