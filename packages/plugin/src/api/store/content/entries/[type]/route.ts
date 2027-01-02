import type {
  MedusaResponse,
  MedusaStoreRequest,
} from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { POST } from "../../../../../definitions/content-types/post"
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
  const { offset, limit, category } = query
  const channelIds = channelsOf(req, query)
  const { type } = addressedTypeOf(req.params.type!)
  if (category !== undefined && type !== POST) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Only posts can be asked for by `category`."
    )
  }
  const languages = await languagesOf(req)
  const service = req.scope.resolve<StorefrontStudioService>(
    STOREFRONT_STUDIO_MODULE
  )
  const [entries, count] = await service.listAndCountLiveEntries(
    {
      type,
      sales_channel_ids: channelIds,
      locale: languages.locale,
      category,
    },
    { skip: offset, take: limit }
  )
  res.json({
    entries: await toStoreEntries(req.scope, entries, languages, channelIds),
    count,
    offset,
    limit,
  })
}
