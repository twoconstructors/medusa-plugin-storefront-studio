import type {
  MedusaResponse,
  MedusaStoreRequest,
} from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { recordIn } from "../../../../../definitions"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../../../../modules/storefront-studio"
import { INVALID_PREVIEW_TOKEN } from "../../../../../modules/storefront-studio/domain/errors"
import { previewKeyOf, readPreviewToken } from "../../../../utils/preview-token"
import { isRecordPreviewable } from "../../../../utils/record-visibility"
import { channelsOf } from "../../../../utils/store-channels"
import { languagesOf } from "../../../../utils/store-languages"
import { notLive } from "../../entries/store-entry"
import { toPreviewEntry } from "../preview-entry"
import type { StoreGetPreview } from "../validators"

/** Not in the address, where the logs of servers on the way would have it. */
const TOKEN_HEADER = "x-storefront-studio-preview-token"

export async function GET(
  req: MedusaStoreRequest<unknown, StoreGetPreview>,
  res: MedusaResponse
): Promise<void> {
  const channelIds = channelsOf(req, req.validatedQuery as StoreGetPreview)
  const subject = readPreviewToken(
    previewKeyOf(req.scope),
    req.get(TOKEN_HEADER) ?? ""
  )
  if (!subject || subject.entry_id !== req.params.id) {
    throw invalidToken()
  }
  const version = await req.scope
    .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
    .findPreview(subject.entry_id, subject.version, channelIds)
  if (!version) {
    throw notLive()
  }
  const record = recordIn(version)
  if (
    record !== null &&
    !(await isRecordPreviewable(req.scope, record, channelIds))
  ) {
    throw notLive()
  }
  const languages = await languagesOf(req)
  res.json({
    entry: await toPreviewEntry(req.scope, version, languages, channelIds),
  })
}

/** One answer for all cases, so that nobody learns what is wrong with a token. */
function invalidToken(): MedusaError {
  return new MedusaError(
    MedusaError.Types.UNAUTHORIZED,
    "The preview token is missing, not valid for this content, or has expired.",
    INVALID_PREVIEW_TOKEN
  )
}
