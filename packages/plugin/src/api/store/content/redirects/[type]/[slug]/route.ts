import type {
  MedusaResponse,
  MedusaStoreRequest,
} from "@medusajs/framework/http"
import { channelsOf } from "../../../../../utils/store-channels"
import { languagesOf } from "../../../../../utils/store-languages"
import { addressedTypeOf, notLive } from "../../../entries/store-entry"
import { movedTo } from "../../find-redirect"
import type { StoreGetRedirect } from "../../validators"

/** Where the entry is now that had this address before. */
export async function GET(
  req: MedusaStoreRequest<unknown, StoreGetRedirect>,
  res: MedusaResponse<{ redirect: { url: string } }>
): Promise<void> {
  const channelIds = channelsOf(req, req.validatedQuery as StoreGetRedirect)
  const { type } = addressedTypeOf(req.params.type!)
  const { locale } = await languagesOf(req)
  const slug = req.params.slug!
  const url = await movedTo(req.scope, { type, slug }, channelIds, locale)
  if (url === undefined) {
    throw notLive()
  }
  res.json({ redirect: { url } })
}
