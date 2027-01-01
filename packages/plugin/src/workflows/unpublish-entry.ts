import {
  createWorkflow,
  when,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { emitEventStep } from "@medusajs/medusa/core-flows"
import { EntryEvents } from "./events"
import { removeTranslationsStep } from "./steps/remove-translations"
import { unpublishEntryStep } from "./steps/unpublish-entry"

export type UnpublishEntryWorkflowInput = {
  id: string
}

/**
 * Takes an entry offline, frees its addresses and removes its translations from
 * Medusa. Its draft and its history stay. One that is not live is left as it is,
 * without an event.
 */
export const storefrontStudioUnpublishEntryWorkflow = createWorkflow(
  "storefront-studio-unpublish-entry",
  function (input: UnpublishEntryWorkflowInput) {
    const { entry, previous, slug, locales } = unpublishEntryStep(input.id)
    removeTranslationsStep(previous)
    when({ previous }, (freed) => freed.previous !== null).then(() => {
      emitEventStep({
        eventName: EntryEvents.UNPUBLISHED,
        data: {
          id: entry.id,
          type: entry.type,
          product_id: entry.product_id,
          collection_id: entry.collection_id,
          category_id: entry.category_id,
          slug,
          locales,
        },
      })
    })
    return new WorkflowResponse({ entry })
  }
)
