import { normalizeLocale } from "@medusajs/framework/utils"
import { checkSlug, refuseUnknownKeys, type ContentError } from "./checks"
import { labelOf, type Definition } from "./define"
import {
  plainText,
  type FieldDefinition,
  type FieldValue,
  type StoreFieldValue,
  type StoreImages,
} from "./fields"
import { isRecord } from "./is-record"
import { blockTypes } from "./registry"
import { isStorableText } from "./storable-text"
import { isLocaleCode, ORIGINAL } from "./locales"
import { isTranslatable } from "./translatable"
import {
  checkBlockTranslations,
  checkEntryTranslations,
  titleField,
  type EntryTranslation,
  type TranslatedFields,
  type Translations,
} from "./translations"

/** Medusa's ids are about 30 long. Each error's path repeats the block's id. */
const MAX_BLOCK_ID_LENGTH = 100

/** The largest request body of a create or a save, in bytes. */
export const MAX_BODY_SIZE = 5 * 1024 * 1024

/**
 * Of a draft as it is stored, which can be larger than what was sent: each
 * translation without an `original` gets a copy of it. Below the limit of the
 * body, so that a client can send back the draft that it was given.
 */
const MAX_CONTENT_SIZE = 4.5 * 1024 * 1024

/** `"id":"…",` with an id from the server, which a new block gets later. */
const BLOCK_ID_SIZE = 50

export type FieldValues = Record<string, FieldValue>

export type DraftBlock = {
  /** Missing until the block is first saved. */
  id?: string
  type: string
  /** `null` for all languages. The original is `"original"`. */
  locales: string[] | null
  fields: FieldValues
  translations: Translations<TranslatedFields>
}

export type DraftContent = {
  title: string
  slug: string
  /** `null` for all sales channels. */
  sales_channel_ids: string[] | null
  fields: FieldValues
  translations: Translations<EntryTranslation>
  blocks: DraftBlock[]
}

/**
 * Content from before there were channels has no key for them: it is in all.
 * From before there were translations, it has none, and neither have its blocks.
 */
export type StoredContent = Omit<
  DraftContent,
  "sales_channel_ids" | "translations" | "blocks"
> &
  Partial<Pick<DraftContent, "sales_channel_ids" | "translations">> & {
    blocks: StoredBlock[]
  }

export type StoredBlock = Omit<DraftBlock, "translations"> &
  Partial<Pick<DraftBlock, "translations">>

/** An error on a publish. A save only warns about it. */
export const NO_CHANNEL: ContentError = {
  path: "sales_channel_ids",
  code: "required",
  message: "At least one sales channel is required.",
}

/** `content` is there only when there are no errors. */
export type ContentCheck =
  | { content: DraftContent; errors: [] }
  | { content: null; errors: ContentError[] }

/**
 * Checks the shape of a draft and returns it as it is stored, with every field
 * present. Missing required fields are allowed. Any other key than those of
 * `DraftContent` is refused, so a route takes `revision` off the request's body
 * first. The size is checked here only, because a publish stores what was saved.
 */
export function checkDraft(type: Definition, input: unknown): ContentCheck {
  const checked = checkContent(type, input, false)
  if (checked.content && isTooLarge(checked.content)) {
    return {
      content: null,
      errors: [
        {
          path: "",
          code: "too_large",
          message: `The draft, with the originals beside its translations, can be at most ${MAX_CONTENT_SIZE / 1024 / 1024} MB.`,
        },
      ],
    }
  }
  return checked
}

/**
 * Checks everything a live entry needs, and reports all problems at once.
 * Whether its channels exist and its slug is free, only the database knows.
 */
export function checkForPublish(
  type: Definition,
  input: unknown
): ContentCheck {
  return checkContent(type, input, true)
}

/**
 * The Store API form of a type's or a block's own fields, from its live row and
 * the texts that Medusa has for it in the language of the answer. A translation
 * that is missing, or that was broken in Medusa's screen, gives the original, and
 * an original that does not pass its check an empty value. So does an image that
 * does not exist. `images` has those of `storeImageIds` that do.
 */
export function toStoreFields(
  definition: Definition,
  row: Record<string, unknown>,
  images: StoreImages,
  translations: Record<string, unknown> = {}
): Record<string, StoreFieldValue> {
  const result: Record<string, StoreFieldValue> = {}
  for (const [name, field] of Object.entries(definition.fields)) {
    const values = [
      ...usableValues(definition, name, row, translations),
      field.empty,
    ].map((value) => field.toStore(value, images))
    result[name] = values.find((value) => value !== undefined) ?? null
  }
  return result
}

/** The ids of the images that `toStoreFields` needs, also of those that are gone. */
export function storeImageIds(
  definition: Definition,
  row: Record<string, unknown>,
  translations: Record<string, unknown> = {}
): string[] {
  return Object.entries(definition.fields).flatMap(([name, { kind }]) =>
    kind === "image"
      ? usableValues(definition, name, row, translations).map(String)
      : []
  )
}

/**
 * A text that is in no definition, such as a title, in the language of the
 * answer, as `toStoreFields` has a field.
 */
export function toStoreText(original: string, translation: unknown): string {
  return String(usableValue(titleField, translation) ?? original)
}

/** What a field can show: its translation, or else its original. */
function usableValues(
  { model, fields }: Definition,
  name: string,
  row: Record<string, unknown>,
  translations: Record<string, unknown>
): FieldValue[] {
  const values = isTranslatable(model, name)
    ? [translations[name], row[name]]
    : [row[name]]
  return values.flatMap((value) => usableValue(fields[name], value) ?? [])
}

/** `undefined` for a value that is empty or does not pass its field's check. */
function usableValue(
  { parse, empty }: FieldDefinition,
  value: unknown
): FieldValue | undefined {
  const parsed = parse(value ?? empty)
  return "value" in parsed && parsed.value !== empty ? parsed.value : undefined
}

/**
 * Adds up the size as JSON and stops at the limit. The whole text is never
 * built: with a large original in many languages, it could be hundreds of MB.
 */
function isTooLarge(content: DraftContent): boolean {
  let left = MAX_CONTENT_SIZE - content.blocks.length * BLOCK_ID_SIZE
  const add = (value: unknown): void => {
    if (left < 0) {
      return
    }
    if (typeof value !== "object" || value === null) {
      left -= Buffer.byteLength(JSON.stringify(value))
      return
    }
    // Two brackets, and for each key its quotes, a colon and a comma.
    left -= 2
    for (const [key, item] of Object.entries(value)) {
      left -= key.length + 4
      add(item)
    }
  }
  add(content)
  return left < 0
}

function checkContent(
  type: Definition,
  input: unknown,
  publishing: boolean
): ContentCheck {
  if (!isRecord(input)) {
    return {
      content: null,
      errors: [
        { path: "", code: "invalid_type", message: "Content must be an object." },
      ],
    }
  }

  const errors: ContentError[] = []
  refuseUnknownKeys(
    input,
    ["title", "slug", "sales_channel_ids", "fields", "translations", "blocks"],
    "",
    errors
  )
  const title = checkTitle(input.title, publishing, errors)
  const slug = checkSlug(input.slug, "slug", errors)
  if (publishing && (input.slug ?? "") === "") {
    errors.push({
      path: "slug",
      code: "required",
      message: "Address is required.",
    })
  }
  const sales_channel_ids = checkChannels(
    input.sales_channel_ids,
    publishing,
    errors
  )
  const fields = checkFields(type, input.fields, "fields", publishing, errors)
  const content: DraftContent = {
    title,
    slug,
    sales_channel_ids,
    fields,
    translations: checkEntryTranslations(
      type,
      input.translations,
      { title, fields },
      errors
    ),
    blocks: checkBlocks(input.blocks, publishing, errors),
  }
  return errors.length > 0
    ? { content: null, errors }
    : { content, errors: [] }
}

function checkTitle(
  input: unknown,
  publishing: boolean,
  errors: ContentError[]
): string {
  const title = input ?? ""
  if (typeof title !== "string") {
    errors.push({
      path: "title",
      code: "invalid_type",
      message: "The title must be a text.",
    })
    return ""
  }
  const parsed = plainText(title)
  if ("problem" in parsed) {
    errors.push({ path: "title", ...parsed.problem })
    return ""
  }
  if (publishing && parsed.value === "") {
    errors.push({
      path: "title",
      code: "required",
      message: "Title is required.",
    })
  }
  return parsed.value
}

function checkChannels(
  input: unknown,
  publishing: boolean,
  errors: ContentError[]
): string[] | null {
  const ids = input ?? null
  if (!isListOfTexts(ids)) {
    errors.push({
      path: "sales_channel_ids",
      code: "invalid_type",
      message: "Sales channels must be a list of ids, or null for all.",
    })
    return null
  }
  if (publishing && ids?.length === 0) {
    errors.push(NO_CHANNEL)
  }
  return ids && [...new Set(ids)]
}

function checkFields(
  definition: Definition,
  input: unknown,
  path: string,
  publishing: boolean,
  errors: ContentError[]
): FieldValues {
  const values = input ?? {}
  if (!isRecord(values)) {
    errors.push({
      path,
      code: "invalid_type",
      message: "Fields must be an object.",
    })
    return {}
  }

  const known = Object.entries(definition.fields)
  refuseUnknownKeys(
    values,
    known.map(([name]) => name),
    path,
    errors
  )

  const result: FieldValues = {}
  for (const [name, field] of known) {
    const parsed = field.parse(values[name] ?? field.empty)
    if ("problem" in parsed) {
      errors.push({ path: `${path}.${name}`, ...parsed.problem })
      continue
    }
    result[name] = parsed.value
    if (publishing && field.required && parsed.value === "") {
      errors.push({
        path: `${path}.${name}`,
        code: "required",
        message: `${labelOf(definition, name)} is required.`,
      })
    }
  }

  if (publishing) {
    for (const group of definition.together ?? []) {
      // A refused value is not in `result`. It was filled in, so the others of
      // its group are still needed.
      const missing = group.filter((name) => result[name] === "")
      if (missing.length < group.length) {
        for (const name of missing) {
          if (definition.fields[name].required) {
            // Reported above.
            continue
          }
          const others = group.filter((other) => other !== name)
          errors.push({
            path: `${path}.${name}`,
            code: "incomplete_group",
            message: `${labelOf(definition, name)} is required together with: ${others
              .map((other) => labelOf(definition, other))
              .join(", ")}.`,
          })
        }
      }
    }
  }
  return result
}

function checkBlocks(
  input: unknown,
  publishing: boolean,
  errors: ContentError[]
): DraftBlock[] {
  const blocks = input ?? []
  if (!Array.isArray(blocks)) {
    errors.push({
      path: "blocks",
      code: "invalid_type",
      message: "Blocks must be a list.",
    })
    return []
  }
  const ids = new Set<string>()
  return blocks.flatMap((block: unknown, index) => {
    const checked = checkBlock(block, index, ids, publishing, errors)
    return checked ? [checked] : []
  })
}

function checkBlock(
  block: unknown,
  index: number,
  ids: Set<string>,
  publishing: boolean,
  errors: ContentError[]
): DraftBlock | null {
  if (!isRecord(block)) {
    errors.push({
      path: `blocks.${index}`,
      code: "invalid_type",
      message: "A block must be an object.",
    })
    return null
  }

  // A refused id is left out of the paths; the block's position stands in.
  const id = isBlockId(block.id) ? block.id : undefined
  const path = `blocks.${id ?? index}`

  if (id === undefined && block.id !== undefined && block.id !== null) {
    errors.push({
      path: `${path}.id`,
      code: "invalid_id",
      message: `A block's id must be a text of 1 to ${MAX_BLOCK_ID_LENGTH} characters.`,
    })
  }
  if (id !== undefined && ids.has(id)) {
    errors.push({
      path: `${path}.id`,
      code: "duplicate_id",
      message: "Two blocks have the same id.",
    })
  }
  if (id !== undefined) {
    ids.add(id)
  }
  refuseUnknownKeys(
    block,
    ["id", "type", "locales", "fields", "translations"],
    path,
    errors
  )

  const locales = checkBlockLocales(block.locales, `${path}.locales`, errors)

  if (typeof block.type !== "string") {
    errors.push({
      path: `${path}.type`,
      code: "invalid_type",
      message: "A block must have a type.",
    })
    return null
  }
  const definition = blockTypes.get(block.type)
  if (!definition) {
    errors.push({
      path: `${path}.type`,
      code: "unknown_block",
      message: `There is no block of type "${block.type}".`,
    })
    return null
  }

  const fields = checkFields(
    definition,
    block.fields,
    `${path}.fields`,
    publishing,
    errors
  )
  return {
    ...(id !== undefined && { id }),
    type: definition.type,
    locales,
    fields,
    translations: checkBlockTranslations(
      definition,
      block.translations,
      fields,
      `${path}.translations`,
      errors
    ),
  }
}

function checkBlockLocales(
  input: unknown,
  path: string,
  errors: ContentError[]
): string[] | null {
  const codes = input ?? null
  if (!isListOfTexts(codes)) {
    errors.push({
      path,
      code: "invalid_type",
      message: "Languages must be a list of language codes, or null for all.",
    })
    return null
  }
  if (codes === null) {
    return null
  }
  const locales = new Set<string>()
  for (const code of codes) {
    const locale = normalizeLocale(code)
    if (locale === ORIGINAL || isLocaleCode(code)) {
      locales.add(locale)
    } else {
      errors.push({
        path,
        code: "invalid_locale",
        message: `"${code}" is not a language code, such as "de-DE", or "${ORIGINAL}".`,
      })
    }
  }
  return [...locales]
}

function isBlockId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value !== "" &&
    value.length <= MAX_BLOCK_ID_LENGTH &&
    isStorableText(value)
  )
}

/** Or `null`, which stands for all: of the languages, or of the channels. */
function isListOfTexts(value: unknown): value is string[] | null {
  return (
    value === null ||
    (Array.isArray(value) &&
      value.every(
        (text) =>
          typeof text === "string" && text !== "" && isStorableText(text)
      ))
  )
}
