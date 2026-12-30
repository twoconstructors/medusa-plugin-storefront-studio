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
import type { StoreGetSettings } from "./validators"

/** The settings of the channel, or else the default ones. Never a mix of both. */
export async function GET(
  req: MedusaStoreRequest<unknown, StoreGetSettings>,
  res: MedusaResponse
): Promise<void> {
  const channelIds = channelsOf(req, req.validatedQuery as StoreGetSettings)
  const languages = await languagesOf(req)
  const service = req.scope.resolve<StorefrontStudioService>(
    STOREFRONT_STUDIO_MODULE
  )
  const entry = await service.findLiveRoleEntry(
    "settings",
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
