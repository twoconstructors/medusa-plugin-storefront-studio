import type {
  MedusaResponse,
  MedusaStoreRequest,
} from "@medusajs/framework/http"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../../../../../modules/storefront-studio"
import { channelsOf } from "../../../../../utils/store-channels"
import {
  contentTypeOf,
  notLive,
  toStoreBlocks,
  toStoreEntry,
} from "../../store-entry"
import type { StoreGetEntry } from "../../validators"

export async function GET(
  req: MedusaStoreRequest<unknown, StoreGetEntry>,
  res: MedusaResponse
): Promise<void> {
  const channelIds = channelsOf(req, req.validatedQuery as StoreGetEntry)
  const type = contentTypeOf(req.params.type)
  const service = req.scope.resolve<StorefrontStudioService>(
    STOREFRONT_STUDIO_MODULE
  )
  const entry = await service.findLiveEntry(
    type.type,
    req.params.slug,
    channelIds
  )
  if (!entry) {
    throw notLive()
  }
  res.json({
    entry: { ...toStoreEntry(type, entry), blocks: toStoreBlocks(entry) },
  })
}
