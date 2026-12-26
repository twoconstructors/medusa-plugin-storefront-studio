import { MedusaError } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { IMAGE_TOO_LARGE, MAX_IMAGE_SIZE } from "../../images/formats"
import { readImageFile } from "../../images/image-file"
import { uploadedName } from "../../images/name"

/**
 * Finds out from the bytes alone what the file is, or refuses it. `content` is
 * in base64.
 */
export const checkImageFileStep = createStep(
  "check-image-file",
  async ({ name, content }: { name: string; content: string }) => {
    const bytes = Buffer.from(content, "base64")
    const read =
      bytes.length > MAX_IMAGE_SIZE
        ? { problem: IMAGE_TOO_LARGE }
        : readImageFile(bytes)
    if ("problem" in read) {
      const { code, message } = read.problem
      throw new MedusaError(MedusaError.Types.INVALID_DATA, message, code)
    }
    const { image } = read
    return new StepResponse({
      ...image,
      name: uploadedName(name, image.type),
      size: bytes.length,
    })
  }
)
