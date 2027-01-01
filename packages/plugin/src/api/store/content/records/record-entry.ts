import type {
  MedusaResponse,
  MedusaStoreRequest,
} from "@medusajs/framework/http"
import type { RecordKind } from "../../../../definitions"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../../../modules/storefront-studio"
import { isRecordVisible } from "../../../utils/record-visibility"
import { channelsOf } from "../../../utils/store-channels"
import { languagesOf } from "../../../utils/store-languages"
import { notLive, toWholeStoreEntry } from "../entries/store-entry"
import type { StoreGetRecordEntry } from "./validators"

/**
 * Answers with the entry that describes the record whose id is in the address, for
 * those who can see the record.
 */
export async function sendRecordEntry(
  req: MedusaStoreRequest<unknown, StoreGetRecordEntry>,
  res: MedusaResponse,
  kind: RecordKind
): Promise<void> {
  const channelIds = channelsOf(req, req.validatedQuery as StoreGetRecordEntry)
  const languages = await languagesOf(req)
  const { id } = req.params
  // The type of these entries has the name of the kind.
  const entry = await req.scope
    .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
    .findLiveRecordEntry(kind, id, languages.locale)
  if (!entry || !(await isRecordVisible(req.scope, { kind, id }, channelIds))) {
    throw notLive()
  }
  res.json({
    entry: await toWholeStoreEntry(req.scope, entry, languages, channelIds),
  })
}
