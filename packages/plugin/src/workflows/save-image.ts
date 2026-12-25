import {
  createWorkflow,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import {
  checkImageChangesStep,
  type ImageInput,
} from "./steps/check-image-changes"
import { saveImageStep } from "./steps/save-image"

export type SaveImageWorkflowInput = ImageInput

/**
 * Changes the name, the alt text and its translations. Visitors see it at once:
 * an image has no draft.
 */
export const storefrontStudioSaveImageWorkflow = createWorkflow(
  "storefront-studio-save-image",
  function (input: SaveImageWorkflowInput) {
    const changes = checkImageChangesStep(input)
    const image = saveImageStep(changes)
    return new WorkflowResponse({ image })
  }
)
