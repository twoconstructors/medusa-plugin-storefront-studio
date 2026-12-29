import type { MedusaContainer } from "@medusajs/framework/types"
import { MedusaError } from "@medusajs/framework/utils"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import { deleteWithTexts } from "./medusa-texts"

type Gone = {
  /** The id of the entry that belongs to it, if there is one. */
  find: () => Promise<string | undefined>
  /** Whether Medusa still has it. */
  isThere: () => Promise<boolean>
}

/**
 * Deletes the entry of something that is gone in Medusa, such as a product or a
 * sales channel, and returns what an event has of it. `null` when there is none, or
 * when what it belongs to is there, for example because it was restored since.
 */
export async function deleteEntryOfGone(
  container: MedusaContainer,
  { find, isThere }: Gone
) {
  const service = container.resolve<StorefrontStudioService>(
    STOREFRONT_STUDIO_MODULE
  )
  const id = await find()
  if (id === undefined || (await isThere())) {
    return null
  }
  let isRestored = false
  try {
    const deleted = await deleteWithTexts(container, id, (removeTexts) =>
      service.deleteEntry(id, async (state) => {
        // Again, because this can have waited for its turn and for the lock.
        isRestored = await isThere()
        if (isRestored) {
          throw new MedusaError(
            MedusaError.Types.NOT_ALLOWED,
            `What the entry "${id}" belongs to is there again.`
          )
        }
        await removeTexts(state)
      })
    )
    return { id, ...deleted }
  } catch (error) {
    if (isRestored) {
      return null
    }
    // Someone else has just deleted it, such as a create that is undone.
    if (
      MedusaError.isMedusaError(error) &&
      error.type === MedusaError.Types.NOT_FOUND &&
      (await find()) === undefined
    ) {
      return null
    }
    throw error
  }
}
