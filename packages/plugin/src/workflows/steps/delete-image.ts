import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { imageNotFound } from "../../modules/storefront-studio/domain/images"
import { deleteImageWithTexts } from "./image-texts"

/**
 * Deletes an image and its translations, and returns the id of its file, which
 * is still there. Has no compensation, because deleting is permanent: a workflow
 * does what can fail before this step.
 */
export const deleteImageStep = createStep(
  "delete-image",
  async (id: string, { container }) => {
    const fileId = await deleteImageWithTexts(container, id)
    if (fileId === undefined) {
      throw imageNotFound(id)
    }
    return new StepResponse(fileId)
  }
)
