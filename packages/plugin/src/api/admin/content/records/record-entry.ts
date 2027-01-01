import type { AuthenticatedMedusaRequest } from "@medusajs/framework/http"
import type { RecordKind } from "../../../../definitions"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../../../modules/storefront-studio"
import { withSavers } from "../../../utils/saved-by"
import { storeLanguages } from "../../../utils/store-languages"

/**
 * The entry that describes a record of Medusa, as the list of products has those of
 * products. `null` when there is none.
 */
export async function entryOf(
  scope: AuthenticatedMedusaRequest["scope"],
  kind: RecordKind,
  id: string
) {
  const { others } = await storeLanguages(scope)
  const entries = await scope
    .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
    .listRecordEntries(kind, [id], others)
  const [entry] = await withSavers(scope, entries)
  return entry ?? null
}
