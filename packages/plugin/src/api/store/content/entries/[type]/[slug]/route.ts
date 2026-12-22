import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../../../../../modules/storefront-studio"
import {
  contentTypeOf,
  notLive,
  toStoreBlocks,
  toStoreEntry,
} from "../../store-entry"

export async function GET(
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> {
  const type = contentTypeOf(req.params.type)
  const service = req.scope.resolve<StorefrontStudioService>(
    STOREFRONT_STUDIO_MODULE
  )
  const entry = await service.findLiveEntry(type.type, req.params.slug)
  if (!entry) {
    throw notLive()
  }
  res.json({
    entry: { ...toStoreEntry(type, entry), blocks: toStoreBlocks(entry) },
  })
}
