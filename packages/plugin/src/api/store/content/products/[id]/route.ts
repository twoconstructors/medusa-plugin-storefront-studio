import type {
  MedusaResponse,
  MedusaStoreRequest,
} from "@medusajs/framework/http"
import { sendRecordEntry } from "../../records/record-entry"
import type { StoreGetRecordEntry } from "../../records/validators"

/** The description of a product, for those who can see the product. */
export async function GET(
  req: MedusaStoreRequest<unknown, StoreGetRecordEntry>,
  res: MedusaResponse
): Promise<void> {
  await sendRecordEntry(req, res, "product")
}
