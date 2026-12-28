import type { MedusaContainer } from "@medusajs/framework/types"
import { MedusaError, Modules } from "@medusajs/framework/utils"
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
import { contentTypeOf } from "./content-type-of"
import { supportedLocales } from "./locale-warnings"

type FirstContentInput = {
  type: string
  product_id?: string | null
  content?: unknown
}

/**
 * What a new entry starts from, which still has to be checked: what was sent, or
 * Medusa's own texts for a type that describes its records.
 */
export const firstContentStep = createStep(
  "first-content",
  async (
    { type, product_id = null, content = {} }: FirstContentInput,
    { container }
  ) => {
    const { record } = contentTypeOf(type)
    if (record === undefined) {
      // The check refuses a key that the type does not have, with all other errors.
      return new StepResponse(
        product_id !== null && isRecord(content)
          ? { ...content, product_id }
          : content
      )
    }
    const errors: ContentError[] = []
    if (product_id === null) {
      errors.push({
        path: "product_id",
        code: "required",
        message: "A product is required.",
      })
    }
    refuseUnknownKeys(isRecord(content) ? content : {}, [], "", errors)
    if (product_id === null || errors.length > 0) {
      throw new InvalidContentError(errors)
    }
    return new StepResponse(await firstDescription(container, product_id))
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
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `There is no product with the id "${productId}".`
    )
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
