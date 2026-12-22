import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../../../../modules/storefront-studio"
import { contentTypeOf, toStoreEntry } from "../store-entry"
import type { StoreListEntries } from "../validators"

export async function GET(
  req: MedusaRequest<unknown, StoreListEntries>,
  res: MedusaResponse
): Promise<void> {
  const type = contentTypeOf(req.params.type)
  const { offset, limit } = req.validatedQuery as StoreListEntries
  const service = req.scope.resolve<StorefrontStudioService>(
    STOREFRONT_STUDIO_MODULE
  )
  const { entries, count } = await service.listLiveEntries(type.type, {
    offset,
    limit,
  })
  res.json({
    entries: entries.map((entry) => toStoreEntry(type, entry)),
    count,
    offset,
    limit,
  })
}
