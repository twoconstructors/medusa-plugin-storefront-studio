import {
  createWorkflow,
  when,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { emitEventStep } from "@medusajs/medusa/core-flows"
import { ImageEvents } from "./events"
import {
  checkImageChangesStep,
  type ImageInput,
} from "./steps/check-image-changes"
import { findLiveImageEntriesStep } from "./steps/find-live-image-entries"
import { saveImageStep } from "./steps/save-image"

export type SaveImageWorkflowInput = ImageInput

/**
 * Changes the name, the alt text and its translations. Visitors see it at once:
 * an image has no draft. There is an event only when an alt text has changed.
 */
export const storefrontStudioSaveImageWorkflow = createWorkflow(
  "storefront-studio-save-image",
  function (input: SaveImageWorkflowInput) {
    const changes = checkImageChangesStep(input)
    const { image, has_new_alt } = saveImageStep(changes)
    when({ has_new_alt }, (saved) => saved.has_new_alt).then(() => {
      const entries = findLiveImageEntriesStep(image.id)
      emitEventStep({
        eventName: ImageEvents.UPDATED,
        data: { id: image.id, entries },
      })
    })
    return new WorkflowResponse({ image })
  }
)
