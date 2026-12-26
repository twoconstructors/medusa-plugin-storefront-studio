import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { saveImage, undoSaveImage, type ImageChanges } from "./image-texts"

/**
 * Changes an image and its translations in Medusa. The changes were checked. Also
 * returns whether an alt text is another one now, in any language.
 */
export const saveImageStep = createStep(
  "save-image",
  async (changes: ImageChanges, { container }) => {
    const { image, undo } = await saveImage(container, changes)
    const { previous, changes: translations } = undo
    const has_new_alt = image.alt !== previous.alt || translations.length > 0
    return new StepResponse({ image, has_new_alt }, undo)
  },
  async (undo, { container }) => {
    if (undo) {
      await undoSaveImage(container, undo)
    }
  }
)
