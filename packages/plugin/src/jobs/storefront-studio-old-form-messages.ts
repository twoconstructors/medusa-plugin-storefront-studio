import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { storefrontStudioDeleteOldFormMessagesWorkflow } from "../workflows/delete-old-form-messages"

/** In one transaction, so that a large first run does not hold all of them. */
const BATCH = 1000

/**
 * Deletes the form messages that are older than the store keeps them. Without the
 * option `forms.keepDays`, that is none. Two servers can run it at once, and what one
 * run leaves, the next one deletes.
 */
export default async function deleteOldFormMessages(
  container: MedusaContainer
): Promise<void> {
  let total = 0
  for (;;) {
    const {
      result: { deleted },
    } = await storefrontStudioDeleteOldFormMessagesWorkflow(container).run({
      input: { limit: BATCH },
    })
    total += deleted
    if (deleted < BATCH) {
      break
    }
  }
  if (total > 0) {
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .info(`Form messages that were kept long enough are deleted: ${total}.`)
  }
}

export const config = {
  name: "storefront-studio-old-form-messages",
  // Once a day, at night in Europe.
  schedule: "0 3 * * *",
}
