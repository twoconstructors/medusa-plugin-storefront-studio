import { normalizeLocale } from "@medusajs/framework/utils"
import {
  checkSlug,
  goneFields,
  refuseOfRecord,
  refuseUnknownKeys,
  staysAsStored,
  type Check,
  type ContentError,
} from "./checks"
import type { ContentTypeDefinition, Definition } from "./define"
import {
  field,
  type FieldDefinition,
  type FieldProblem,
  type FieldValue,
} from "./fields"
import { isRecord } from "./is-record"
import { ownValue } from "./is-same"
import { isLocaleCode, MAX_LOCALES } from "./locales"
import { isTranslatable } from "./registry"
import { isStorableText } from "./storable-text"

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

/** No definition has a field for the title: it is a column of the entry. */
export const titleField = field.text()

/** `stored` has those of the stored draft. */
export function checkEntryTranslations(
  type: ContentTypeDefinition,
  input: unknown,
  original: { title: string; fields: Record<string, FieldValue> },
  stored: Translations<EntryTranslation> | undefined,
  check: Check
): Translations<EntryTranslation> {
  const { errors } = check
  return checkLocales(input, "translations", errors, (translation, path, locale) => {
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
    const before = ownValue(stored, locale)
    const title = checkText(
      titleField,
      translation.title,
      original.title,
      before?.title,
      `${path}.title`,
      check
    )
    const slug = checkSlug(translation.slug, `${path}.slug`, errors)
    if (type.record !== undefined) {
      refuseOfRecord(
        { title: title !== undefined, slug: slug !== "" },
        path,
        errors
      )
    }
    return {
      is_enabled: isEnabled === true,
      slug,
      ...(title && { title }),
      fields: checkFields(
        type,
        translation.fields,
        original.fields,
        before?.fields,
        `${path}.fields`,
        check
      ),
    }
  })
}

/** Of a block, or of an item of a list. `stored` has those that it is stored with. */
export function checkBlockTranslations(
  block: Pick<Definition, "model" | "fields">,
  input: unknown,
  originals: Record<string, unknown>,
  stored: Translations<TranslatedFields> | undefined,
  path: string,
  check: Check
): Translations<TranslatedFields> {
  return checkLocales(input, path, check.errors, (fields, localePath, locale) =>
    checkFields(
      block,
      fields,
      originals,
      ownValue(stored, locale),
      localePath,
      check
    )
  )
}

/** Checks the language codes, and with `check` what there is for each. */
function checkLocales<Translation>(
  input: unknown,
  path: string,
  errors: ContentError[],
  check: (
    translation: Record<string, unknown>,
    path: string,
    locale: string
  ) => Translation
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
      result.set(locale, check(translation, localePath, locale))
    }
  }
  return Object.fromEntries(result)
}

function checkFields(
  definition: Pick<Definition, "model" | "fields">,
  input: unknown,
  originals: Record<string, unknown>,
  stored: TranslatedFields | undefined,
  path: string,
  check: Check
): TranslatedFields {
  const translations = input ?? {}
  if (!isRecord(translations)) {
    check.errors.push({
      path,
      code: "invalid_type",
      message: "Fields must be an object.",
    })
    return {}
  }

  const result: TranslatedFields = goneFields(
    translations,
    Object.keys(definition.fields),
    stored,
    path,
    check,
    wordingOf
  )
  for (const [name, fieldDefinition] of Object.entries(definition.fields)) {
    const translation = translations[name] ?? null
    if (translation === null) {
      continue
    }
    const fieldPath = `${path}.${name}`
    const before = ownValue(stored, name)
    // An item of a list has its translations itself.
    if (
      fieldDefinition.kind === "list" ||
      !isTranslatable(definition.model, name)
    ) {
      const stays = staysAsStored(
        {
          path: fieldPath,
          code: "not_translatable",
          message: "This is the same in every language.",
        },
        wordingOf(translation),
        wordingOf(before),
        check
      )
      if (stays && before) {
        result[name] = before
      }
      continue
    }
    const text = checkText(
      fieldDefinition,
      translation,
      originals[name],
      before,
      fieldPath,
      check
    )
    if (text) {
      result[name] = text
    }
  }
  return result
}

/** A publish uses `replaces` up, so a client can have one that is not stored now. */
function wordingOf(translation: unknown): unknown {
  if (!isRecord(translation)) {
    return translation
  }
  const { replaces: _replaces, ...wording } = translation
  return wording
}

/**
 * Checks a translation with its field's own check. `undefined` when there is
 * none, which is also what an empty value means. `currentOriginal` has passed
 * the check already, is kept although it does not pass, or is missing in content
 * that is refused. `stored` is the translation that the stored draft has here.
 */
function checkText(
  { parse }: FieldDefinition,
  input: unknown,
  currentOriginal: unknown,
  stored: TranslatedText | undefined,
  path: string,
  check: Check
): TranslatedText | undefined {
  const { errors } = check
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

  /** `mayStay` gets the problem of a text that does not pass. */
  const checkWording = (
    text: unknown,
    mayStay: (problem: FieldProblem) => boolean
  ): string => {
    const parsed = parse(text)
    if ("value" in parsed) {
      return String(parsed.value)
    }
    return mayStay(parsed.problem) ? String(text) : ""
  }
  const sentValue = translation.value ?? ""
  const value = checkWording(sentValue, (problem) =>
    staysAsStored({ path, ...problem }, sentValue, stored?.value, check)
  )
  const current = String(currentOriginal ?? "")
  const sent = translation.original ?? null
  const original =
    sent === null
      ? current
      : checkWording(sent, (problem) => {
          // Nobody sees it: it is only compared, and can be from before the
          // definition changed. So it neither warns nor stops a publish, whose
          // content is a stored draft.
          const stays =
            typeof sent === "string" &&
            (check.isPublish || sent === stored?.original || sent === current)
          if (!stays) {
            errors.push({ path: `${path}.original`, ...problem })
          }
          return stays
        })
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
