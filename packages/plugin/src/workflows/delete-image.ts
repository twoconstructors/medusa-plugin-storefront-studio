import {
  createWorkflow,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { deleteImageStep } from "./steps/delete-image"
import { deleteImageFileStep } from "./steps/delete-image-file"

export type DeleteImageWorkflowInput = {
  id: string
}

/**
 * Deletes an image with its translations and its file. One that a draft or a live
 * entry uses is refused. This is permanent: a workflow that runs this one and
 * fails later cannot undo it.
 */
export const storefrontStudioDeleteImageWorkflow = createWorkflow(
  "storefront-studio-delete-image",
  function (input: DeleteImageWorkflowInput) {
    const fileId = deleteImageStep(input.id)
    deleteImageFileStep(fileId)
    return new WorkflowResponse({ id: input.id })
  }
)
