import { MedusaError, normalizeLocale } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { isLocaleCode, plainText } from "../../definitions"
import { cleanName, MAX_IMAGE_NAME } from "../../images/name"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import type { ImageChanges } from "./image-texts"
import { supportedLocales } from "./locale-warnings"

/** What to change of an image. Only what is there is changed. */
export type ImageInput = {
  id: string
  name?: string
  /** In the original language. */
  alt?: string
  /** By language code. An empty text removes the translation. */
  translations?: Record<string, string>
}

/**
 * Checks what an image is about to get, in the form in which it is stored. An
 * image has no draft, so a language that nobody could see it in is refused.
 */
export const checkImageChangesStep = createStep(
  "check-image-changes",
  async ({ id, name, alt, translations }: ImageInput, { container }) => {
    const original = await container
      .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
      .getDefaultLocale()
    const supported = await supportedLocales(container)
    const checked = new Map<string, string>()
    for (const [key, text] of Object.entries(translations ?? {})) {
      if (!isLocaleCode(key)) {
        throw refused(
          "invalid_locale",
          `"${key}" is not a language code, such as "de-DE".`
        )
      }
      const locale = normalizeLocale(key)
      if (locale === original) {
        throw refused(
          "original_locale",
          `"${locale}" is the language of the original, which is in \`alt\`.`
        )
      }
      if (!supported.has(locale)) {
        throw refused(
          "unknown_locale",
          `The store does not have the language "${locale}".`
        )
      }
      if (checked.has(locale)) {
        throw refused(
          "duplicate_locale",
          `The language "${locale}" is there twice.`
        )
      }
      checked.set(locale, checkText(text))
    }
    return new StepResponse<ImageChanges>({
      id,
      ...(name !== undefined && { name: checkName(name) }),
      ...(alt !== undefined && { alt: checkText(alt) }),
      translations: Object.fromEntries(checked),
      locales: [...supported].filter((code) => code !== original).sort(),
    })
  }
)

function checkName(text: string): string {
  const name = cleanName(text)
  if (name === "") {
    throw refused("required", "An image must have a name.")
  }
  if ([...name].length > MAX_IMAGE_NAME) {
    throw refused(
      "too_long",
      `The name of an image can have up to ${MAX_IMAGE_NAME} characters.`
    )
  }
  return name
}

/** With the check that a page's texts have. */
function checkText(text: string): string {
  const parsed = plainText(text)
  if ("problem" in parsed) {
    throw refused(parsed.problem.code, parsed.problem.message)
  }
  return parsed.value
}

function refused(code: string, message: string): MedusaError {
  return new MedusaError(MedusaError.Types.INVALID_DATA, message, code)
}
