import type { MedusaContainer } from "@medusajs/framework/types"
import { Modules, normalizeLocale } from "@medusajs/framework/utils"
import {
  itemsIn,
  ORIGINAL,
  type ContentError,
  type DraftContent,
} from "../../definitions"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"

/**
 * A warning for each language that the store does not have, and for the one that
 * the original is in: once for its translations, at the first of them, and once
 * for each block that is limited to it.
 */
export async function localeWarnings(
  container: MedusaContainer,
  { translations, blocks }: Pick<DraftContent, "translations" | "blocks">
): Promise<ContentError[]> {
  const translated = new Map<string, string>()
  const addTranslated = (path: string, byLocale: object) => {
    for (const locale of Object.keys(byLocale)) {
      if (!translated.has(locale)) {
        translated.set(locale, `${path}.${locale}`)
      }
    }
  }
  const limited: [locale: string, path: string][] = []
  addTranslated("translations", translations)
  blocks.forEach((block, index) => {
    const path = `blocks.${block.id ?? index}`
    addTranslated(`${path}.translations`, block.translations)
    for (const { item, path: itemPath } of itemsIn(block, path)) {
      addTranslated(`${itemPath}.translations`, item.translations)
    }
    for (const locale of block.locales ?? []) {
      if (locale !== ORIGINAL) {
        limited.push([locale, `${path}.locales`])
      }
    }
  })
  if (translated.size === 0 && limited.length === 0) {
    return []
  }

  const defaultLocale = await container
    .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
    .getDefaultLocale()
  const supported = await supportedLocales(container)
  return [...translated, ...limited].flatMap(([locale, path]): ContentError[] =>
    locale === defaultLocale
      ? [
          {
            path,
            code: "original_locale",
            message: `"${locale}" is the language of the original, which is "${ORIGINAL}" in a block's languages and has no translations.`,
          },
        ]
      : supported.has(locale)
        ? []
        : [
            {
              path,
              code: "unknown_locale",
              message: `The store does not have the language "${locale}".`,
            },
          ]
  )
}

/** The codes of the languages that the store has now in Medusa. */
export async function supportedLocales(
  container: MedusaContainer
): Promise<Set<string>> {
  // The first one, as in Medusa's own list of languages for storefronts.
  const [store] = await container
    .resolve(Modules.STORE)
    .listStores({}, { relations: ["supported_locales"], take: 1 })
  return new Set(
    store?.supported_locales?.map(({ locale_code }) =>
      normalizeLocale(locale_code)
    )
  )
}
