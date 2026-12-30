import type {
  MedusaResponse,
  MedusaStoreRequest,
} from "@medusajs/framework/http"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../../../../modules/storefront-studio"
import { channelsOf } from "../../../../utils/store-channels"
import { languagesOf } from "../../../../utils/store-languages"
import {
  addressedTypeOf,
  toStoreEntries,
  type StoreEntryList,
} from "../store-entry"
import type { StoreListEntries } from "../validators"

export async function GET(
  req: MedusaStoreRequest<unknown, StoreListEntries>,
  res: MedusaResponse<StoreEntryList>
): Promise<void> {
  const query = req.validatedQuery as StoreListEntries
  const { offset, limit } = query
  const channelIds = channelsOf(req, query)
  const { type } = addressedTypeOf(req.params.type)
  const languages = await languagesOf(req)
  const service = req.scope.resolve<StorefrontStudioService>(
    STOREFRONT_STUDIO_MODULE
  )
  const { entries, count } = await service.listLiveEntries(
    type,
    channelIds,
    languages.locale,
    { offset, limit }
  )
  res.json({
    entries: await toStoreEntries(req.scope, entries, languages, channelIds),
    count,
    offset,
    limit,
  })
}
