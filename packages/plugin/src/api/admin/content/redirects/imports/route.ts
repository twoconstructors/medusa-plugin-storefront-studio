import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { storefrontStudioImportRedirectsWorkflow } from "../../../../../workflows/import-redirects"
import { userIdOf } from "../../../../utils/saved-by"

/** Reads a CSV file, and says what it would do. Nothing changes until it is confirmed. */
export async function POST(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
): Promise<void> {
  // `readUpload` has refused a request without a file.
  const { originalname, buffer } = req.file!
  const { result, transaction } = await storefrontStudioImportRedirectsWorkflow(
    req.scope
  ).run({
    input: {
      filename: originalname,
      content: textOf(buffer),
      user_id: userIdOf(req),
    },
  })
  res
    .status(202)
    .json({ transaction_id: transaction.transactionId, summary: result.preview })
}

/** An old encoding would make other addresses of those with letters such as "ū". */
function textOf(buffer: Buffer): string {
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(buffer)
    if (!text.includes("\0")) {
      return text
    }
  } catch {
    // The error below says it.
  }
  throw new MedusaError(
    MedusaError.Types.INVALID_DATA,
    "This is not a CSV file in UTF-8.",
    "redirect_file_not_utf8"
  )
}
