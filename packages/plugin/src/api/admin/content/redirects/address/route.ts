import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import {
  parseAddress,
  wholeAddress,
} from "../../../../../modules/storefront-studio/domain/redirects"
import { findHiddenBy } from "../hidden-by"
import type { AdminCheckAddress } from "../validators"

/**
 * What visitors of a channel, or of any, see at an address now. `path` is the address as
 * a redirect would have it, or `null` when it cannot have one.
 */
export async function GET(
  req: AuthenticatedMedusaRequest<unknown, AdminCheckAddress>,
  res: MedusaResponse
): Promise<void> {
  const { path, sales_channel_id = null } =
    req.validatedQuery as AdminCheckAddress
  const [hidden_by] = await findHiddenBy(req, [{ path, sales_channel_id }])
  const address = parseAddress(path)
  res.json({ path: address && wholeAddress(address), hidden_by })
}
