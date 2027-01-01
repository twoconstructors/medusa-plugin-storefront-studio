import type {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import multer, { memoryStorage, MulterError } from "multer"

/**
 * A middleware that puts the uploaded file in `req.file`, or refuses the request. It stops
 * reading as soon as the file is too large, or there is anything else.
 */
export function uploadReader({
  maxSize,
  tooLarge,
  what,
}: {
  /** In bytes. */
  maxSize: number
  tooLarge: { code: string; message: string }
  /** What the file is, such as "image". */
  what: string
}) {
  const readFile = multer({
    storage: memoryStorage(),
    // Browsers send names in UTF-8. Otherwise they are read as Latin-1.
    defParamCharset: "utf8",
    limits: { fileSize: maxSize, files: 1, fields: 0 },
  }).single("file")
  const notOneFile = () =>
    new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Send one ${what} as \`file\` in a multipart body, and nothing else.`
    )

  return (
    req: MedusaRequest,
    res: MedusaResponse,
    next: MedusaNextFunction
  ): void => {
    readFile(req, res, (error?: unknown) => {
      if (error) {
        next(
          error instanceof MulterError && error.code === "LIMIT_FILE_SIZE"
            ? new MedusaError(
                MedusaError.Types.INVALID_DATA,
                tooLarge.message,
                tooLarge.code
              )
            : // The file is kept in memory, so nothing but the request can be wrong.
              notOneFile()
        )
      } else {
        next(req.file ? undefined : notOneFile())
      }
    })
  }
}
