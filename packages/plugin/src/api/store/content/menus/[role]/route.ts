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
import { notLive } from "../../entries/store-entry"
import { toStoreMenu, type StoreMenu } from "../store-menu"
import type { StoreGetMenu } from "../validators"

/** The menu for one place, such as the header, as a finished tree. */
export async function GET(
  req: MedusaStoreRequest<unknown, StoreGetMenu>,
  res: MedusaResponse<{ menu: StoreMenu }>
): Promise<void> {
  const channelIds = channelsOf(req, req.validatedQuery as StoreGetMenu)
  const languages = await languagesOf(req)
  const role = req.params.role!
  const entry = await req.scope
    .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
    .findLiveRoleEntry("menu", channelIds, languages.locale, role)
  if (!entry) {
    throw notLive()
  }
  res.json({
    menu: await toStoreMenu(req.scope, entry, role, languages, channelIds),
  })
}
