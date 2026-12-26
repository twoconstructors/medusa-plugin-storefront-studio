import type {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import multer, { memoryStorage, MulterError } from "multer"
import { IMAGE_TOO_LARGE, MAX_IMAGE_SIZE } from "../../../../images/formats"

/** Stops reading as soon as the file is too large, or there is anything else. */
const readFile = multer({
  storage: memoryStorage(),
  // Browsers send names in UTF-8. Otherwise they are read as Latin-1.
  defParamCharset: "utf8",
  limits: { fileSize: MAX_IMAGE_SIZE, files: 1, fields: 0 },
}).single("file")

/** Puts the uploaded file in `req.file`, or refuses the request. */
export function readUpload(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction
): void {
  readFile(req, res, (error?: unknown) => {
    if (error) {
      next(
        error instanceof MulterError && error.code === "LIMIT_FILE_SIZE"
          ? new MedusaError(
              MedusaError.Types.INVALID_DATA,
              IMAGE_TOO_LARGE.message,
              IMAGE_TOO_LARGE.code
            )
          : // The file is kept in memory, so nothing but the request can be wrong.
            notOneFile()
      )
    } else {
      next(req.file ? undefined : notOneFile())
    }
  })
}

function notOneFile(): MedusaError {
  return new MedusaError(
    MedusaError.Types.INVALID_DATA,
    "Send one image as `file` in a multipart body, and nothing else."
  )
}
