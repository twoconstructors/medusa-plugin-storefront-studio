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
  async (
    {
      type,
      product_id = null,
      sales_channel_id,
      copy_default,
      role: place,
      copy_from,
      content = {},
    }: FirstContentInput,
    { container }
  ) => {
    const { record, role, hasPlaces, isNamed } = contentTypeOf(type)
    // Each of these keys is known only to a type that describes records, or to one
    // with a role.
    const sent = isRecord(content)
      ? {
          ...content,
          ...(record === undefined && product_id !== null && { product_id }),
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
    if (record !== undefined && product_id === null) {
      errors.push({
        path: "product_id",
        code: "required",
        message: "A product is required.",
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
      product_id === null
        ? isNamed && isRecord(sent)
          ? { title: sent.title }
          : {}
        : await firstDescription(container, product_id)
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
