import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { findHiddenBy } from "../hidden-by"
import type { AdminCheckAddress } from "../validators"

/** What visitors of a channel, or of any, see at an address now. */
export async function GET(
  req: AuthenticatedMedusaRequest<unknown, AdminCheckAddress>,
  res: MedusaResponse
): Promise<void> {
  const { path, sales_channel_id = null } =
    req.validatedQuery as AdminCheckAddress
  const [hidden_by] = await findHiddenBy(req, [{ path, sales_channel_id }])
  res.json({ hidden_by })
}
