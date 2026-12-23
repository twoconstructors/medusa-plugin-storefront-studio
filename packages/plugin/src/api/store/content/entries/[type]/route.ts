import type {
  MedusaResponse,
  MedusaStoreRequest,
} from "@medusajs/framework/http"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../../../../modules/storefront-studio"
import { channelsOf } from "../../../../utils/store-channels"
import { contentTypeOf, toStoreEntry } from "../store-entry"
import type { StoreListEntries } from "../validators"

export async function GET(
  req: MedusaStoreRequest<unknown, StoreListEntries>,
  res: MedusaResponse
): Promise<void> {
  const query = req.validatedQuery as StoreListEntries
  const { offset, limit } = query
  const channelIds = channelsOf(req, query)
  const type = contentTypeOf(req.params.type)
  const service = req.scope.resolve<StorefrontStudioService>(
    STOREFRONT_STUDIO_MODULE
  )
  const { entries, count } = await service.listLiveEntries(
    type.type,
    channelIds,
    { offset, limit }
  )
  res.json({
    entries: entries.map((entry) => toStoreEntry(type, entry)),
    count,
    offset,
    limit,
  })
}
