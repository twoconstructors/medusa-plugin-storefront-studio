import type {
  MedusaResponse,
  MedusaStoreRequest,
} from "@medusajs/framework/http"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../../../modules/storefront-studio"
import { channelsOf } from "../../../utils/store-channels"
import {
  contentTypeOf,
  notLive,
  toStoreBlocks,
  toStoreEntry,
} from "../entries/store-entry"
import type { StoreGetHome } from "./validators"

export async function GET(
  req: MedusaStoreRequest<unknown, StoreGetHome>,
  res: MedusaResponse
): Promise<void> {
  const channelIds = channelsOf(req, req.validatedQuery as StoreGetHome)
  const service = req.scope.resolve<StorefrontStudioService>(
    STOREFRONT_STUDIO_MODULE
  )
  const entry = await service.findHomepage(channelIds)
  if (!entry) {
    throw notLive()
  }
  const type = contentTypeOf(entry.type)
  res.json({
    entry: { ...toStoreEntry(type, entry), blocks: toStoreBlocks(entry) },
  })
}
