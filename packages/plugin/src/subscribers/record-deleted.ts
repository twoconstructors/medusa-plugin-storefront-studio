import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import {
  ContainerRegistrationKeys,
  ProductCategoryWorkflowEvents,
  ProductCollectionWorkflowEvents,
  ProductWorkflowEvents,
} from "@medusajs/framework/utils"
import type { RecordKind } from "../definitions"
import { storefrontStudioDeleteRecordEntryWorkflow } from "../workflows/delete-record-entry"

const KINDS: Record<string, RecordKind> = {
  [ProductWorkflowEvents.DELETED]: "product",
  [ProductCollectionWorkflowEvents.DELETED]: "collection",
  [ProductCategoryWorkflowEvents.DELETED]: "category",
}

/**
 * A product, a collection or a category that is deleted in Medusa loses what
 * describes it. Medusa sends an event for each, so one that fails does not stop the
 * others.
 */
export default async function deleteRecordEntry({
  event: { name, data },
  container,
}: SubscriberArgs<{ id: string }>): Promise<void> {
  const kind = KINDS[name]
  try {
    await storefrontStudioDeleteRecordEntryWorkflow(container).run({
      input: { type: kind, record_id: data.id },
    })
  } catch (error) {
    // Medusa logs the error without the record.
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .error(
        `The ${kind} "${data.id}" was deleted, but its ${kind === "product" ? "description" : "content"} could not be deleted.`
      )
    throw error
  }
}

export const config: SubscriberConfig = {
  event: Object.keys(KINDS),
  context: { subscriberId: "storefront-studio-record-deleted" },
}
