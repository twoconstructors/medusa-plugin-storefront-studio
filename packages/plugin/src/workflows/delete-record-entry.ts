import {
  createWorkflow,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { emitEventStep } from "@medusajs/medusa/core-flows"
import type { RecordKind } from "../definitions"
import { EntryEvents } from "./events"
import { deleteRecordEntryStep } from "./steps/delete-record-entry"

export type DeleteRecordEntryWorkflowInput = {
  /** `product`, `collection` or `category`. */
  type: RecordKind
  /** The id that the record had in Medusa. */
  record_id: string
}

/**
 * Deletes what describes a product, a collection or a category that was deleted in
 * Medusa, with its draft, its history, its translations and its uses of images. The
 * plugin runs it for each of them that is deleted. It does nothing while the record
 * is there, so it can be run again for an entry that was left over. This is
 * permanent.
 */
export const storefrontStudioDeleteRecordEntryWorkflow = createWorkflow(
  "storefront-studio-delete-record-entry",
  function (input: DeleteRecordEntryWorkflowInput) {
    const deleted = deleteRecordEntryStep({
      kind: input.type,
      id: input.record_id,
    })
    // No event for an empty list.
    const data = transform(deleted, (entry) => (entry ? [entry] : []))
    emitEventStep({ eventName: EntryEvents.DELETED, data })
    return new WorkflowResponse({ deleted })
  }
)
