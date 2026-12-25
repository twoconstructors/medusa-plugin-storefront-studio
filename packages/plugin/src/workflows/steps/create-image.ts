import { randomUUID } from "node:crypto"
import { Modules } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { imageExtensions, type ImageType } from "../../images/formats"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import type { NewImage } from "../../modules/storefront-studio/images"
import { deleteImageFile } from "./delete-image-file"
import { deleteImageWithTexts } from "./image-texts"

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
    }: Omit<NewImage, "file_id" | "url" | "type"> & {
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
        content,
        access: "public",
      })
    try {
      const created = await container
        .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
        .addImage({ ...image, type, file_id, url })
      return new StepResponse(created, created.id)
    } catch (error) {
      await deleteImageFile(container, file_id)
      throw error
    }
  },
  async (id, { container }) => {
    const fileId = id && (await deleteImageWithTexts(container, id))
    if (fileId) {
      await deleteImageFile(container, fileId)
    }
  }
)
