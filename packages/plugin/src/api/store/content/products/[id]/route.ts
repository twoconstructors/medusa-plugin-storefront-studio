import type {
  MedusaResponse,
  MedusaStoreRequest,
} from "@medusajs/framework/http"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../../../../modules/storefront-studio"
import { isVisible } from "../../../../utils/product-visibility"
import { channelsOf } from "../../../../utils/store-channels"
import { languagesOf } from "../../../../utils/store-languages"
import { notLive, toWholeStoreEntry } from "../../entries/store-entry"
import type { StoreGetProductEntry } from "../validators"

/** The description of a product, for those who can see the product. */
export async function GET(
  req: MedusaStoreRequest<unknown, StoreGetProductEntry>,
  res: MedusaResponse
): Promise<void> {
  const channelIds = channelsOf(req, req.validatedQuery as StoreGetProductEntry)
  const languages = await languagesOf(req)
  const service = req.scope.resolve<StorefrontStudioService>(
    STOREFRONT_STUDIO_MODULE
  )
  const productId = req.params.id
  const entry = await service.findLiveRecordEntry(
    "product",
    productId,
    languages.locale
  )
  if (!entry || !(await isVisible(req.scope, productId, channelIds))) {
    throw notLive()
  }
  res.json({
    entry: await toWholeStoreEntry(req.scope, entry, languages, channelIds),
  })
}
