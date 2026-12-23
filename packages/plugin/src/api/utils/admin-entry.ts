import type { MedusaRequest } from "@medusajs/framework/http"
import type { Draft, EntryWith } from "../../modules/storefront-studio/entries"
import { findMedusaEdits } from "../../workflows/steps/medusa-texts"
import { withSavers } from "./saved-by"

/**
 * An entry as the admin routes return it when it is not in a list: with who
 * saved its draft, and the live texts that were edited in Medusa, or `null` when
 * those are not known.
 */
export async function toAdminEntry(
  scope: MedusaRequest["scope"],
  entry: EntryWith<Draft>
) {
  const [withSaver] = await withSavers(scope, [entry])
  return { ...withSaver, medusa_edits: await findMedusaEdits(scope, entry) }
}
