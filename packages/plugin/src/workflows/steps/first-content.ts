import type { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  isLocaleCode,
  refuseUnknownKeys,
  RECORD_KEYS,
  recordKinds,
  toRichText,
  type ContentError,
  type DescribedRecord,
  type RecordIds,
} from "../../definitions"
import { isRecord } from "../../definitions/is-record"
import { isStorableText } from "../../definitions/storable-text"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import { InvalidContentError } from "../../modules/storefront-studio/domain/errors"
import { recordNotFound } from "./check-record"
import { contentTypeOf } from "./content-type-of"
import { supportedLocales } from "./locale-warnings"

type FirstContentInput = Partial<RecordIds> & {
  type: string
  sales_channel_id?: string | null
  copy_default?: boolean
  role?: string | null
  copy_from?: string | null
  content?: unknown
}

/**
 * What a new entry starts from, which still has to be checked: what was sent, or
 * Medusa's own texts for a type that describes its records. One of a type with a
 * role takes no content, because a create can return one that is there already: it
 * is empty here but for its name, and `copyStep` has the copy of another one.
 */
export const firstContentStep = createStep(
  "first-content",
  async (input: FirstContentInput, { container }) => {
    const {
      type,
      sales_channel_id,
      copy_default,
      role: place,
      copy_from,
      content = {},
    } = input
    const { record, role, hasPlaces, isNamed } = contentTypeOf(type)
    // Each of these keys is known only to a type that describes records, or to one
    // with a role.
    const sent = isRecord(content)
      ? {
          ...content,
          ...Object.fromEntries(
            recordKinds.flatMap((kind) => {
              const key = RECORD_KEYS[kind]
              const id = input[key] ?? null
              return kind === record || id === null ? [] : [[key, id]]
            })
          ),
          ...(role === undefined &&
            sales_channel_id !== undefined && { sales_channel_id }),
          ...((role === undefined || hasPlaces) &&
            copy_default !== undefined && { copy_default }),
          ...(!hasPlaces && place !== undefined && { role: place }),
          ...(!hasPlaces && copy_from !== undefined && { copy_from }),
        }
      : content
    if (record === undefined && role === undefined) {
      // The check refuses a key that the type does not have, with all other errors.
      return new StepResponse(sent)
    }
    const errors: ContentError[] = []
    const recordId = record && (input[RECORD_KEYS[record]] ?? null)
    if (record !== undefined && recordId === null) {
      errors.push({
        path: RECORD_KEYS[record],
        code: "required",
        message: `A ${record} is required.`,
      })
    }
    if (hasPlaces) {
      const places = await container
        .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
        .getMenuPlaces()
      if (!places.some((known) => known.role === place)) {
        errors.push({
          path: "role",
          code: (place ?? "") === "" ? "required" : "invalid_option",
          message: `The place must be one of: ${places
            .map((known) => known.role)
            .join(", ")}.`,
        })
      }
    }
    const isForDefault = (sales_channel_id ?? null) === null
    if (role !== undefined && !hasPlaces && copy_default && isForDefault) {
      errors.push({
        path: "copy_default",
        code: "nothing_to_copy",
        message: "Only one for a sales channel can be a copy of the default.",
      })
    }
    refuseUnknownKeys(
      isRecord(sent) ? sent : {},
      isNamed ? ["title"] : [],
      "",
      errors
    )
    if (errors.length > 0) {
      throw new InvalidContentError(errors)
    }
    return new StepResponse(
      record !== undefined && recordId != null
        ? await firstDescription(container, { kind: record, id: recordId })
        : isNamed && isRecord(sent)
          ? { title: sent.title }
          : {}
    )
  }
)

/** What Medusa's translations call each kind of record that has a description. */
const REFERENCES = { product: "product", category: "product_category" } as const

/**
 * Medusa's plain description of a record, and its translations in the languages
 * that the store has now. Medusa keeps those of a language that was removed, and
 * accepts any text as a code, also one that a draft cannot have. A collection has no
 * description in Medusa, so its first draft is empty.
 */
async function firstDescription(
  container: MedusaContainer,
  record: DescribedRecord
): Promise<object> {
  const found = await findDescribed(container, record)
  if (!found) {
    throw recordNotFound(record)
  }
  if (record.kind === "collection") {
    return {}
  }

  const original = await container
    .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
    .getDefaultLocale()
  const locales = [...(await supportedLocales(container))].filter(
    (code) => code !== original && isLocaleCode(code)
  )
  const translated =
    locales.length > 0
      ? await container.resolve(Modules.TRANSLATION).listTranslations({
          reference: REFERENCES[record.kind],
          reference_id: record.id,
          locale_code: locales,
        })
      : []
  return {
    fields: { description: toRichText(found.description ?? "") },
    translations: Object.fromEntries(
      translated.flatMap(({ locale_code, translations }) => {
        const { description } = translations
        const value =
          typeof description === "string" ? toRichText(description) : ""
        return value === ""
          ? []
          : [[locale_code, { fields: { description: { value } } }]]
      })
    ),
  }
}

async function findDescribed(
  container: MedusaContainer,
  { kind, id }: DescribedRecord
): Promise<{ description?: string | null } | undefined> {
  // PostgreSQL would fail on it, and no record can have it.
  if (!isStorableText(id)) {
    return undefined
  }
  const service = container.resolve(Modules.PRODUCT)
  if (kind === "collection") {
    const [collection] = await service.listProductCollections(
      { id },
      { select: ["id"], take: 1 }
    )
    return collection && {}
  }
  const config = { select: ["id" as const, "description" as const], take: 1 }
  const [found] =
    kind === "product"
      ? await service.listProducts({ id }, config)
      : await service.listProductCategories({ id }, config)
  return found
}
