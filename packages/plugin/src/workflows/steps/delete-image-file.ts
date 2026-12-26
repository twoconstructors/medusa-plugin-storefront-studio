import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { messageOf } from "./medusa-texts"

/** Runs after the image is gone, because a file cannot be put back. */
export const deleteImageFileStep = createStep(
  "delete-image-file",
  async (fileId: string, { container }) => {
    await deleteImageFile(container, fileId)
    return new StepResponse(null)
  }
)

/** Deletes a file. One that cannot be deleted is left over, and logged. */
export async function deleteImageFile(
  container: MedusaContainer,
  fileId: string
): Promise<void> {
  try {
    await container.resolve(Modules.FILE).deleteFiles(fileId)
  } catch (error) {
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .error(
        `The file "${fileId}", which no image in the library has any more, could not be deleted: ${messageOf(error)}`
      )
  }
}
