import { container } from "@medusajs/framework"
import type { Logger } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import type { ExtraLocale } from "./domain/options"

/**
 * Adds the languages that Medusa's list does not have yet. Runs when the
 * application starts, where Medusa ignores an error without a word: this logs it.
 */
export async function addExtraLocales(
  locales: ExtraLocale[],
  logger: Logger
): Promise<void> {
  if (locales.length === 0) {
    return
  }
  try {
    // Only the application's container has Medusa's other modules.
    const translations = container.resolve(Modules.TRANSLATION)
    const findMissing = async () => {
      const known = await translations.listLocales(
        { code: locales.map(({ code }) => code) },
        { select: ["code"], take: locales.length }
      )
      const codes = new Set(known.map(({ code }) => code))
      return locales.filter(({ code }) => !codes.has(code))
    }

    const missing = await findMissing()
    if (missing.length === 0) {
      return
    }
    try {
      await translations.createLocales(missing)
    } catch (error) {
      // Another server that started at the same time may have added them.
      if ((await findMissing()).length > 0) {
        throw error
      }
    }
  } catch (error) {
    logger.error(
      `The languages in the option "extraLocales" could not be added to Medusa's list: ${error instanceof Error ? error.message : error}`
    )
  }
}
