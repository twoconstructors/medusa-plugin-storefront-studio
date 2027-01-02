import type {
  MedusaResponse,
  MedusaStoreRequest,
} from "@medusajs/framework/http"
import { parseAddress } from "../../../../modules/storefront-studio/domain/redirects"
import { channelsOf } from "../../../utils/store-channels"
import { languagesOf } from "../../../utils/store-languages"
import { notLive } from "../entries/store-entry"
import { findRedirect, type StoreRedirect } from "./find-redirect"
import type { StoreFindRedirect } from "./validators"

/** Where a visitor goes on who opened an address at which there is nothing. */
export async function GET(
  req: MedusaStoreRequest<unknown, StoreFindRedirect>,
  res: MedusaResponse<{ redirect: StoreRedirect }>
): Promise<void> {
  const query = req.validatedQuery as StoreFindRedirect
  const channelIds = channelsOf(req, query)
  const { locale } = await languagesOf(req)
  const address = parseAddress(query.path)
  const redirect =
    address && (await findRedirect(req.scope, address, channelIds, locale))
  if (!redirect) {
    throw notLive()
  }
  res.json({ redirect })
}
