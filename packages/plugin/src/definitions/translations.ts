import { normalizeLocale } from "@medusajs/framework/utils"
import { checkSlug, refuseUnknownKeys, type ContentError } from "./checks"
import type { Definition } from "./define"
import { field, type FieldDefinition, type FieldValue } from "./fields"
import { isRecord } from "./is-record"
import { isLocaleCode } from "./locales"
import { isStorableText } from "./storable-text"
import { isTranslatable } from "./translatable"

export type TranslatedText = {
  /**
   * Empty only beside `replaces`, to remove the text in Medusa: otherwise a
   * missing translation is not stored.
   */
  value: string
  /** The wording it was made from. Out of date when the original differs. */
  original: string
  /** The text edited in Medusa that this one may overwrite, exactly as it is. */
  replaces?: string
}

/** By the name of the field. */
export type TranslatedFields = Record<string, TranslatedText>

export type EntryTranslation = {
  /** Whether the entry is live in the language. */
  is_enabled: boolean
  /** The address in the language. An empty one means the original's. */
  slug: string
  title?: TranslatedText
  fields: TranslatedFields
}

/** By language code, in the form that Medusa gives it. */
export type Translations<Translation> = Record<string, Translation>

/** In one `translations` object. Medusa's own list has about 50 languages. */
const MAX_LOCALES = 200

/** Every type has a title, so no definition has a field for it. */
export const titleField = field.text()

export function checkEntryTranslations(
  type: Definition,
  input: unknown,
  original: { title: string; fields: Record<string, FieldValue> },
  errors: ContentError[]
): Translations<EntryTranslation> {
  return checkLocales(input, "translations", errors, (translation, path) => {
    refuseUnknownKeys(
      translation,
      ["is_enabled", "slug", "title", "fields"],
      path,
      errors
    )
    const isEnabled = translation.is_enabled ?? true
    if (typeof isEnabled !== "boolean") {
      errors.push({
        path: `${path}.is_enabled`,
        code: "invalid_type",
        message: "This must be true or false.",
      })
    }
    const title = checkText(
      titleField,
      translation.title,
      original.title,
      `${path}.title`,
      errors
    )
    return {
      is_enabled: isEnabled === true,
      slug: checkSlug(translation.slug, `${path}.slug`, errors),
      ...(title && { title }),
      fields: checkFields(
        type,
        translation.fields,
        original.fields,
        `${path}.fields`,
        errors
      ),
    }
  })
}

export function checkBlockTranslations(
  block: Definition,
  input: unknown,
  originals: Record<string, FieldValue>,
  path: string,
  errors: ContentError[]
): Translations<TranslatedFields> {
  return checkLocales(input, path, errors, (fields, localePath) =>
    checkFields(block, fields, originals, localePath, errors)
  )
}

/** Checks the language codes, and with `check` what there is for each. */
function checkLocales<Translation>(
  input: unknown,
  path: string,
  errors: ContentError[],
  check: (translation: Record<string, unknown>, path: string) => Translation
): Translations<Translation> {
  const translations = input ?? {}
  if (!isRecord(translations)) {
    errors.push({
      path,
      code: "invalid_type",
      message: "Translations must be an object with a key for each language.",
    })
    return {}
  }
  const entries = Object.entries(translations)
  if (entries.length > MAX_LOCALES) {
    errors.push({
      path,
      code: "too_many_locales",
      message: `There can be translations in at most ${MAX_LOCALES} languages.`,
    })
    return {}
  }
  const result = new Map<string, Translation>()
  for (const [key, value] of entries) {
    if (!isLocaleCode(key)) {
      errors.push({
        path: `${path}.${key}`,
        code: "invalid_locale",
        message: `"${key}" is not a language code, such as "de-DE".`,
      })
      continue
    }
    const locale = normalizeLocale(key)
    const localePath = `${path}.${locale}`
    const translation = value ?? {}
    if (result.has(locale)) {
      errors.push({
        path: localePath,
        code: "duplicate_locale",
        message: `The language "${locale}" is there twice.`,
      })
    } else if (!isRecord(translation)) {
      errors.push({
        path: localePath,
        code: "invalid_type",
        message: "The translations of a language must be an object.",
      })
    } else {
      result.set(locale, check(translation, localePath))
    }
  }
  return Object.fromEntries(result)
}

function checkFields(
  definition: Definition,
  input: unknown,
  originals: Record<string, FieldValue>,
  path: string,
  errors: ContentError[]
): TranslatedFields {
  const translations = input ?? {}
  if (!isRecord(translations)) {
    errors.push({
      path,
      code: "invalid_type",
      message: "Fields must be an object.",
    })
    return {}
  }
  refuseUnknownKeys(translations, Object.keys(definition.fields), path, errors)

  const result: TranslatedFields = {}
  for (const [name, fieldDefinition] of Object.entries(definition.fields)) {
    const translation = translations[name] ?? null
    if (translation === null) {
      continue
    }
    const fieldPath = `${path}.${name}`
    if (!isTranslatable(definition.model, name)) {
      errors.push({
        path: fieldPath,
        code: "not_translatable",
        message: "This is the same in every language.",
      })
      continue
    }
    const text = checkText(
      fieldDefinition,
      translation,
      originals[name],
      fieldPath,
      errors
    )
    if (text) {
      result[name] = text
    }
  }
  return result
}

/**
 * Checks a translation with its field's own check. `undefined` when there is
 * none, which is also what an empty value means. `currentOriginal` has passed
 * the check already, or is missing in content that is refused.
 */
function checkText(
  { parse }: FieldDefinition,
  input: unknown,
  currentOriginal: FieldValue | undefined,
  path: string,
  errors: ContentError[]
): TranslatedText | undefined {
  const translation = input ?? {}
  if (!isRecord(translation)) {
    errors.push({
      path,
      code: "invalid_type",
      message: "A translation must be an object with a value.",
    })
    return undefined
  }
  refuseUnknownKeys(translation, ["value", "original", "replaces"], path, errors)

  const check = (text: unknown, textPath: string): string => {
    const parsed = parse(text)
    if ("problem" in parsed) {
      errors.push({ path: textPath, ...parsed.problem })
      return ""
    }
    return String(parsed.value)
  }
  const value = check(translation.value ?? "", path)
  const sent = translation.original ?? null
  const original =
    sent === null
      ? String(currentOriginal ?? "")
      : check(sent, `${path}.original`)
  const replaces = checkReplaces(
    translation.replaces ?? undefined,
    `${path}.replaces`,
    errors
  )
  if (value === "" && !replaces) {
    return undefined
  }
  return { value, original, ...(replaces !== undefined && { replaces }) }
}

/**
 * Not checked as the field is: Medusa's screen accepts any text, and one that is
 * broken has to be named here to be overwritten.
 */
function checkReplaces(
  replaces: unknown,
  path: string,
  errors: ContentError[]
): string | undefined {
  if (replaces === undefined) {
    return undefined
  }
  if (typeof replaces === "string" && isStorableText(replaces)) {
    return replaces
  }
  errors.push({
    path,
    code: typeof replaces === "string" ? "invalid_text" : "invalid_type",
    message: "This must be the text that is in Medusa.",
  })
  return undefined
}

/**
 * The same content without `replaces`, for a draft that was published, a copy and
 * a restored version: each was a decision about what was in Medusa at that time.
 */
export function withoutReplaces<
  Content extends {
    translations?: Translations<EntryTranslation>
    blocks: { translations?: Translations<TranslatedFields> }[]
  },
>(content: Content): Content {
  return {
    ...content,
    // Content from before there were translations stays as it is.
    ...(content.translations && {
      translations: mapValues(content.translations, ({ title, ...rest }) => ({
        ...rest,
        ...withoutReplacesIn(title ? { title } : {}),
        fields: withoutReplacesIn(rest.fields),
      })),
    }),
    blocks: content.blocks.map((block) => ({
      ...block,
      ...(block.translations && {
        translations: mapValues(block.translations, withoutReplacesIn),
      }),
    })),
  }
}

function withoutReplacesIn(fields: TranslatedFields): TranslatedFields {
  return Object.fromEntries(
    Object.entries(fields).flatMap(([name, { value, original }]) =>
      value === "" ? [] : [[name, { value, original }]]
    )
  )
}

function mapValues<From, To>(
  values: Record<string, From>,
  map: (value: From) => To
): Record<string, To> {
  return Object.fromEntries(
    Object.entries(values).map(([key, value]) => [key, map(value)])
  )
}
