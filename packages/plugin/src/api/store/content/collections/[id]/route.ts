import type {
  MedusaResponse,
  MedusaStoreRequest,
} from "@medusajs/framework/http"
import { sendRecordEntry } from "../../records/record-entry"
import type { StoreGetRecordEntry } from "../../records/validators"

/** The content of a collection, which everyone can see. */
export async function GET(
  req: MedusaStoreRequest<unknown, StoreGetRecordEntry>,
  res: MedusaResponse
): Promise<void> {
  await sendRecordEntry(req, res, "collection")
}
