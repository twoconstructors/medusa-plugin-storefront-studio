import type { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  isLocaleCode,
  refuseUnknownKeys,
  toRichText,
  type ContentError,
} from "../../definitions"
import { isRecord } from "../../definitions/is-record"
import { isStorableText } from "../../definitions/storable-text"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import { InvalidContentError } from "../../modules/storefront-studio/errors"
import { productNotFound } from "./check-product"
import { contentTypeOf } from "./content-type-of"
import { supportedLocales } from "./locale-warnings"

type FirstContentInput = {
  type: string
  product_id?: string | null
  content?: unknown
}

/**
 * What a new entry starts from, which still has to be checked: what was sent, or
 * Medusa's own texts for a type that describes its records. One of a type with a
 * role starts empty, because a create can return one that is there already.
 */
export const firstContentStep = createStep(
  "first-content",
  async (
    { type, product_id = null, content = {} }: FirstContentInput,
    { container }
  ) => {
    const { record, role } = contentTypeOf(type)
    // Only a type that describes records knows this key.
    const sent =
      record === undefined && product_id !== null && isRecord(content)
        ? { ...content, product_id }
        : content
    if (record === undefined && role === undefined) {
      // The check refuses a key that the type does not have, with all other errors.
      return new StepResponse(sent)
    }
    const errors: ContentError[] = []
    if (record !== undefined && product_id === null) {
      errors.push({
        path: "product_id",
        code: "required",
        message: "A product is required.",
      })
    }
    const values = isRecord(sent) ? sent : {}
    // `null` is for all channels without an entry of their own.
    const isForDefault = role !== undefined && values.sales_channel_id === null
    refuseUnknownKeys(
      values,
      isForDefault ? ["sales_channel_id"] : [],
      "",
      errors
    )
    if (errors.length > 0) {
      throw new InvalidContentError(errors)
    }
    return new StepResponse(
      product_id === null ? {} : await firstDescription(container, product_id)
    )
  }
)

/**
 * Medusa's plain description of a product, and its translations in the languages
 * that the store has now. Medusa keeps those of a language that was removed, and
 * accepts any text as a code, also one that a draft cannot have.
 */
async function firstDescription(
  container: MedusaContainer,
  productId: string
): Promise<object> {
  // PostgreSQL would fail on it, and no product can have it.
  const [product] = isStorableText(productId)
    ? await container
        .resolve(Modules.PRODUCT)
        .listProducts(
          { id: productId },
          { select: ["id", "description"], take: 1 }
        )
    : []
  if (!product) {
    throw productNotFound(productId)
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
          reference: "product",
          reference_id: productId,
          locale_code: locales,
        })
      : []
  return {
    fields: { description: toRichText(product.description ?? "") },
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
