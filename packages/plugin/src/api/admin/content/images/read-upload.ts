import { IMAGE_TOO_LARGE, MAX_IMAGE_SIZE } from "../../../../images/formats"
import { uploadReader } from "../../../utils/read-upload"

export const readUpload = uploadReader({
  maxSize: MAX_IMAGE_SIZE,
  tooLarge: IMAGE_TOO_LARGE,
  what: "image",
})
