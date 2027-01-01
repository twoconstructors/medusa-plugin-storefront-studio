import type {
  MedusaResponse,
  MedusaStoreRequest,
} from "@medusajs/framework/http"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../../../../../modules/storefront-studio"
import { targetsOf } from "../../../../../utils/link-targets"
import { channelsOf } from "../../../../../utils/store-channels"
import { languagesOf } from "../../../../../utils/store-languages"
import { addressedTypeOf, notLive } from "../../../entries/store-entry"
import type { StoreGetRedirect } from "../../validators"

/** Where the entry is now that had this address before. */
export async function GET(
  req: MedusaStoreRequest<unknown, StoreGetRedirect>,
  res: MedusaResponse<{ redirect: { url: string } }>
): Promise<void> {
  const channelIds = channelsOf(req, req.validatedQuery as StoreGetRedirect)
  const { type } = addressedTypeOf(req.params.type)
  const { locale } = await languagesOf(req)
  const id = await req.scope
    .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
    .findMovedEntryId(type, req.params.slug, channelIds, locale)
  if (id === undefined) {
    throw notLive()
  }
  // As a link to it, which has its address at this moment.
  const link = `${type}:${id}`
  const targets = await targetsOf(req.scope, [link], channelIds, locale, null)
  const url = targets.get(link)?.url
  if (url === undefined) {
    throw notLive()
  }
  res.json({ redirect: { url } })
}
