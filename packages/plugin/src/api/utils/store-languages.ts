import type {
  MedusaRequest,
  MedusaStoreRequest,
} from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import {
  translatedRowIds,
  type LiveEntry,
} from "../../modules/storefront-studio/domain/live"
import { supportedLocales } from "../../workflows/steps/locale-warnings"

type Languages = {
  /** The languages that the store has besides that of the original, sorted. */
  others: string[]
  /** The code of the original's language, if the store named it. */
  original: string | null
}

export type StoreLanguages = Languages & {
  /** The language to answer in. `null` for the original. */
  locale: string | null
}

/** The live texts in one language, by the id of the row that they translate. */
export type LiveTexts = ReadonlyMap<string, Record<string, unknown>>

/** The languages of the store now. */
export async function storeLanguages(
  scope: MedusaRequest["scope"]
): Promise<Languages> {
  const original = await scope
    .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
    .getDefaultLocale()
  const supported = await supportedLocales(scope)
  const others = [...supported].filter((code) => code !== original).sort()
  return { others, original }
}

/**
 * The languages of the store now, and the one that the request names in `locale`
 * or in the header `x-medusa-locale`, which Medusa has read and normalised. One
 * that the store does not have means the original: Medusa itself would go on
 * serving a language that was removed.
 */
export async function languagesOf(
  req: MedusaStoreRequest
): Promise<StoreLanguages> {
  const { others, original } = await storeLanguages(req.scope)
  const locale = others.find((code) => code === req.locale) ?? null
  return { locale, others, original }
}

/** The texts of these entries in the language that they are shown in. */
export async function liveTextsOf(
  scope: MedusaStoreRequest["scope"],
  entries: LiveEntry[]
): Promise<LiveTexts> {
  return await textsIn(
    scope,
    localeOf(entries),
    entries.flatMap((entry) =>
      entry.locale === null ? [] : translatedRowIds(entry.id, entry)
    )
  )
}

/**
 * The language that the entries of one answer are shown in, which is the same for
 * all of them. `null` for the original.
 */
export function localeOf(entries: Pick<LiveEntry, "locale">[]): string | null {
  return entries.find(({ locale }) => locale !== null)?.locale ?? null
}

/**
 * The texts that Medusa has for these rows in a language. It leaves out those of
 * a field that is switched off in its settings.
 */
export async function textsIn(
  scope: MedusaStoreRequest["scope"],
  locale: string | null,
  rowIds: string[]
): Promise<LiveTexts> {
  if (locale === null || rowIds.length === 0) {
    return new Map()
  }
  const found = await scope
    .resolve(Modules.TRANSLATION)
    .listTranslations({ reference_id: rowIds, locale_code: locale })
  return new Map(
    found.map(({ reference_id, translations }) => [reference_id, translations])
  )
}
