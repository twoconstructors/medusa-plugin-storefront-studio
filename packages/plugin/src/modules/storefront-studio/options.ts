import { MedusaError, normalizeLocale } from "@medusajs/framework/utils"
import { PLUGIN_NAME } from "../../constants"
import { isLocaleCode } from "../../definitions"
import { isRecord } from "../../definitions/is-record"
import { isStorableText } from "../../definitions/storable-text"

export type ExtraLocale = { code: string; name: string }

export type PluginOptions = {
  /** The language that the originals are in. */
  defaultLocale: string | null
  /** Languages to add to Medusa's list. */
  extraLocales: ExtraLocale[]
}

/**
 * Checks the plugin's options from the store's Medusa config, and names the one
 * that is wrong. Medusa adds keys of its own to them, so others are ignored.
 */
export function parseOptions(
  options: Record<string, unknown> = {}
): PluginOptions {
  const extraLocales = options.extraLocales ?? []
  if (!Array.isArray(extraLocales)) {
    throw malformed("extraLocales", "a list of { code, name }")
  }
  const codes = new Set<string>()
  return {
    defaultLocale:
      options.defaultLocale === undefined || options.defaultLocale === null
        ? null
        : parseCode(options.defaultLocale, "defaultLocale"),
    extraLocales: extraLocales.map((locale: unknown, index) => {
      const path = `extraLocales[${index}]`
      if (!isRecord(locale)) {
        throw malformed(path, "an object with a code and a name")
      }
      const code = parseCode(locale.code, `${path}.code`)
      if (codes.has(code)) {
        throw malformed(`${path}.code`, `there once, but "${code}" is repeated`)
      }
      codes.add(code)
      const { name } = locale
      if (
        typeof name !== "string" ||
        name.trim() === "" ||
        !isStorableText(name)
      ) {
        throw malformed(`${path}.name`, "the name of the language")
      }
      return { code, name: name.trim() }
    }),
  }
}

function parseCode(value: unknown, path: string): string {
  if (typeof value !== "string" || !isLocaleCode(value)) {
    throw malformed(path, 'a language code, such as "lv-LV"')
  }
  return normalizeLocale(value)
}

function malformed(path: string, expected: string): MedusaError {
  return new MedusaError(
    MedusaError.Types.INVALID_ARGUMENT,
    `The option "${path}" of ${PLUGIN_NAME} must be ${expected}.`
  )
}
