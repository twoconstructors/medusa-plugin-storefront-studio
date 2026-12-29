import type {
  MedusaResponse,
  MedusaStoreRequest,
} from "@medusajs/framework/http"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../../../modules/storefront-studio"
import { channelsOf } from "../../../utils/store-channels"
import { languagesOf } from "../../../utils/store-languages"
import { notLive, toWholeStoreEntry } from "../entries/store-entry"
import type { StoreGetHome } from "./validators"

export async function GET(
  req: MedusaStoreRequest<unknown, StoreGetHome>,
  res: MedusaResponse
): Promise<void> {
  const channelIds = channelsOf(req, req.validatedQuery as StoreGetHome)
  const languages = await languagesOf(req)
  const service = req.scope.resolve<StorefrontStudioService>(
    STOREFRONT_STUDIO_MODULE
  )
  const entry = await service.findHomepage(channelIds, languages.locale)
  if (!entry) {
    throw notLive()
  }
  res.json({
    entry: await toWholeStoreEntry(req.scope, entry, languages, channelIds),
  })
}
