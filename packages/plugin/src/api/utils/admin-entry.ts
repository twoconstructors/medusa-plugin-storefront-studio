import type { MedusaRequest } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import type { Draft, EntryWith } from "../../modules/storefront-studio/domain/entries"
import type { OldAddress } from "../../modules/storefront-studio/domain/old-addresses"
import { findMedusaEdits } from "../../workflows/steps/medusa-texts"
import { withSavers } from "./saved-by"

/**
 * An entry as the admin routes return it when it is not in a list: with who
 * saved its draft, the live texts that were edited in Medusa, and the addresses
 * that it had. Each of the last two is `null` when it could not be read.
 */
export async function toAdminEntry(
  scope: MedusaRequest["scope"],
  entry: EntryWith<Draft>
) {
  const [withSaver] = await withSavers(scope, [entry])
  return {
    ...withSaver,
    medusa_edits: await findMedusaEdits(scope, entry),
    old_addresses: await findOldAddresses(scope, entry.id),
  }
}

/** An error here would look as if a change that is stored had failed. */
async function findOldAddresses(
  scope: MedusaRequest["scope"],
  id: string
): Promise<OldAddress[] | null> {
  try {
    return await scope
      .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
      .listOldAddresses(id)
  } catch (error) {
    scope
      .resolve(ContainerRegistrationKeys.LOGGER)
      .error(
        `The old addresses of the entry "${id}" could not be read: ${error instanceof Error ? error.message : error}`
      )
    return null
  }
}
