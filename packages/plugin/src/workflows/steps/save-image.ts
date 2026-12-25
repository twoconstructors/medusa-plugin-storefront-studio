import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { saveImage, undoSaveImage, type ImageChanges } from "./image-texts"

/** Changes an image and its translations in Medusa. The changes were checked. */
export const saveImageStep = createStep(
  "save-image",
  async (changes: ImageChanges, { container }) => {
    const { image, undo } = await saveImage(container, changes)
    return new StepResponse(image, undo)
  },
  async (undo, { container }) => {
    if (undo) {
      await undoSaveImage(container, undo)
    }
  }
)
