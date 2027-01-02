import { randomUUID } from "node:crypto"
import type { MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  generateEntityId,
  Modules,
} from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { isRecord } from "../../definitions/is-record"
import { imageExtensions, type ImageType } from "../../images/formats"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import { IMAGE_IN_USE } from "../../modules/storefront-studio/domain/errors"
import {
  IMAGE_ID_PREFIX,
  type NewImage,
} from "../../modules/storefront-studio/domain/images"
import { deleteImageFile } from "./delete-image-file"
import { deleteImageWithTexts } from "./image-texts"
import { messageOf } from "./medusa-texts"

/**
 * Stores a file that was checked, and adds it to the library. One step, so that
 * the file never goes while the image stays. `content` is in base64.
 */
export const createImageStep = createStep(
  "create-image",
  async (
    {
      content,
      type,
      ...image
    }: Omit<NewImage, "id" | "file_id" | "url" | "type"> & {
      type: ImageType
      content: string
    },
    { container }
  ) => {
    const { id: file_id, url } = await container
      .resolve(Modules.FILE)
      .createFiles({
        // Unique, because Medusa's local storage adds only the time to it.
        filename: `${randomUUID()}.${imageExtensions[type]}`,
        mimeType: type,
        // Encoded again, so that the bytes that were checked are stored. Medusa
        // takes base64 in any other form, such as with line breaks, for text.
        content: Buffer.from(content, "base64").toString("base64"),
        access: "public",
      })
    // Known before the image is added, to find it when that seems to fail.
    const id = generateEntityId(undefined, IMAGE_ID_PREFIX)
    try {
      const created = await container
        .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
        .createImage({ ...image, id, type, file_id, url })
      return new StepResponse(created, id)
    } catch (error) {
      await undoFailedImage(container, id, file_id)
      throw error
    }
  },
  async (id, { container }) => {
    if (!id) {
      return
    }
    try {
      const fileId = await deleteImageWithTexts(container, id)
      if (fileId) {
        await deleteImageFile(container, fileId)
      }
    } catch (error) {
      if (!isImageInUse(error)) {
        throw error
      }
      container
        .resolve(ContainerRegistrationKeys.LOGGER)
        .warn(
          `The image "${id}" stays, although its upload is undone: content uses it since.`
        )
    }
  }
)

const isImageInUse = (error: unknown): boolean =>
  isRecord(error) && error.code === IMAGE_IN_USE

/**
 * The image can be there all the same, because Medusa sends its events after the
 * commit. The file is deleted only when it is certain that no image has it.
 */
async function undoFailedImage(
  container: MedusaContainer,
  id: string,
  fileId: string
): Promise<void> {
  try {
    await deleteImageWithTexts(container, id)
  } catch (error) {
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .error(
        `Adding the image "${id}" failed, but it may be in the library, so its file "${fileId}" is kept: ${messageOf(error)}`
      )
    return
  }
  await deleteImageFile(container, fileId)
}
