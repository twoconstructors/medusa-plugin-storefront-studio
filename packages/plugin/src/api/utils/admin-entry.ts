import type { MedusaRequest } from "@medusajs/framework/http"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import type { Draft, EntryWith } from "../../modules/storefront-studio/entries"
import { findMedusaEdits } from "../../workflows/steps/medusa-texts"
import { withSavers } from "./saved-by"

/**
 * An entry as the admin routes return it when it is not in a list: with who
 * saved its draft, the live texts that were edited in Medusa, or `null` when
 * those are not known, and the addresses that it had.
 */
export async function toAdminEntry(
  scope: MedusaRequest["scope"],
  entry: EntryWith<Draft>
) {
  const [withSaver] = await withSavers(scope, [entry])
  return {
    ...withSaver,
    medusa_edits: await findMedusaEdits(scope, entry),
    old_addresses: await scope
      .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
      .listOldAddresses(entry.id),
  }
}
