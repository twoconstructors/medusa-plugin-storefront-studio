import type { ExecArgs } from "@medusajs/framework/types"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../modules/storefront-studio"

/**
 * Finds the addresses that pages had before there was a table for them, so that
 * they lead to the pages too. `db:migrate` runs this once, by the name of the file.
 */
export default async function fillOldAddresses({
  container,
}: Pick<ExecArgs, "container">): Promise<void> {
  const service = container.resolve<StorefrontStudioService>(
    STOREFRONT_STUDIO_MODULE
  )
  let last: string | null = null
  do {
    // Each call does some more, in a transaction of its own.
    last = await service.fillOldAddresses(last)
  } while (last !== null)
}
