import type { ExecArgs } from "@medusajs/framework/types"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../modules/storefront-studio"

/**
 * Counts the translations of the drafts from before there was a table for it.
 * `db:migrate` runs this once. Medusa remembers it by the name of the file alone,
 * so that has to be different from every script of the store and other plugins.
 */
export default async function countTranslations({
  container,
}: Pick<ExecArgs, "container">): Promise<void> {
  const service = container.resolve<StorefrontStudioService>(
    STOREFRONT_STUDIO_MODULE
  )
  while ((await service.addTranslationCounts()) > 0) {
    // Each call does some more, in a transaction of its own.
  }
}
