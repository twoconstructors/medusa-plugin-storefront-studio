import {
  createWorkflow,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { checkImageFileStep } from "./steps/check-image-file"
import { createImageStep } from "./steps/create-image"

export type UploadImageWorkflowInput = {
  /** What the library calls it. Says nothing about what the file is. */
  name: string
  /** The file, in base64. */
  content: string
  user_id: string | null
}

/** Checks a file, stores it and adds it to the media library. */
export const storefrontStudioUploadImageWorkflow = createWorkflow(
  "storefront-studio-upload-image",
  function (input: UploadImageWorkflowInput) {
    const file = checkImageFileStep({
      name: input.name,
      content: input.content,
    })
    const image = createImageStep(
      transform({ file, input }, ({ file, input }) => ({
        ...file,
        content: input.content,
        created_by: input.user_id,
      }))
    )
    return new WorkflowResponse({ image })
  }
)
