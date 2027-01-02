import type {
  MedusaResponse,
  MedusaStoreRequest,
} from "@medusajs/framework/http"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../../../../../modules/storefront-studio"
import { channelsOf } from "../../../../../utils/store-channels"
import { languagesOf } from "../../../../../utils/store-languages"
import { addressedTypeOf, notLive, toWholeStoreEntry } from "../../store-entry"
import type { StoreGetEntry } from "../../validators"

export async function GET(
  req: MedusaStoreRequest<unknown, StoreGetEntry>,
  res: MedusaResponse
): Promise<void> {
  const channelIds = channelsOf(req, req.validatedQuery as StoreGetEntry)
  const { type } = addressedTypeOf(req.params.type!)
  const languages = await languagesOf(req)
  const service = req.scope.resolve<StorefrontStudioService>(
    STOREFRONT_STUDIO_MODULE
  )
  const entry = await service.findLiveEntry(
    type,
    req.params.slug!,
    channelIds,
    languages.locale
  )
  if (!entry) {
    throw notLive()
  }
  res.json({
    entry: await toWholeStoreEntry(req.scope, entry, languages, channelIds),
  })
}
