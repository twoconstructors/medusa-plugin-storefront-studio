import { normalizeLocale } from "@medusajs/framework/utils"
import { checkSlug, refuseUnknownKeys, type ContentError } from "./checks"
import {
  isInUse,
  labelOf,
  type ContentTypeDefinition,
  type Definition,
} from "./define"
import {
  plainText,
  type FieldDefinition,
  type FieldValue,
  type ListDefinition,
  type StoreFieldValue,
  type StoreImages,
  type StoreValue,
} from "./fields"
import { isRecord } from "./is-record"
import { listsIn, MAX_ITEMS } from "./items"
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

/** Of an entry, or of an item of a list. */
export type FieldValues = Record<string, FieldValue>

/** An item of a list, which is shown wherever its block is. */
export type DraftItem = {
  /** Missing until the item is first saved. */
  id?: string
  fields: FieldValues
  translations: Translations<TranslatedFields>
}

/** Of a block, which can have lists too. */
export type BlockValues = Record<string, FieldValue | DraftItem[]>

export type DraftBlock = {
  /** Missing until the block is first saved. */
  id?: string
  type: string
  /** `null` for all languages. The original is `"original"`. */
  locales: string[] | null
  fields: BlockValues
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
export function checkDraft(
  type: ContentTypeDefinition,
  input: unknown
): ContentCheck {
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
  type: ContentTypeDefinition,
  input: unknown
): ContentCheck {
  return checkContent(type, input, true)
}

/**
 * The Store API form of a type's or a block's own fields, from its live row and
 * the texts that Medusa has for it in the language of the answer. A translation
 * that is missing, or that was broken in Medusa's screen, gives the original, and
 * an original that does not pass its check an empty value. So does an image that
 * does not exist, and a field that does not count beside the others. `images` has
 * those of `storeImageIds` that exist.
 */
export function toStoreFields(
  definition: Pick<Definition, "model" | "fields">,
  row: Record<string, unknown>,
  images: StoreImages,
  translations: Record<string, unknown> = {},
  items: ListRows = {}
): Record<string, StoreFieldValue> {
  return mapValues(definition.fields, (field, name) =>
    field.kind === "list"
      ? (items[name] ?? []).map((item) => ({
          id: String(item.row.id),
          fields: mapValues(field.fields, (itemField, itemName) =>
            toStoreValue(field, itemName, itemField, item, images)
          ),
        }))
      : toStoreValue(definition, name, field, { row, translations }, images)
  )
}

/** The ids of the images that `toStoreFields` needs, also of those that are gone. */
export function storeImageIds(
  { model, fields }: Pick<Definition, "model" | "fields">,
  row: Record<string, unknown>,
  translations: Record<string, unknown> = {},
  items: ListRows = {}
): string[] {
  return Object.entries(fields).flatMap(([name, field]) => {
    if (field.kind === "list") {
      return (items[name] ?? []).flatMap((item) =>
        storeImageIds(field, item.row, item.translations)
      )
    }
    return field.kind === "image"
      ? usableValues(model, name, field, { row, translations }).map(String)
      : []
  })
}

/** A live row, with the texts that Medusa has for it in the answer's language. */
export type TranslatedRow = {
  row: Record<string, unknown>
  translations?: Record<string, unknown>
}

/** The rows of a block's items in their order, by the name of the list. */
export type ListRows = Record<string, TranslatedRow[]>

/**
 * A text that is in no definition, such as a title, in the language of the
 * answer, as `toStoreFields` has a field.
 */
export function toStoreText(original: string, translation: unknown): string {
  return String(usableValue(titleField, translation) ?? original)
}

function toStoreValue(
  definition: Pick<Definition, "model" | "fields">,
  name: string,
  field: FieldDefinition,
  row: TranslatedRow,
  images: StoreImages
): StoreValue {
  const usable = isInUse(definition, field, row.row)
    ? usableValues(definition.model, name, field, row)
    : []
  const values = [...usable, field.empty].map((value) =>
    field.toStore(value, images)
  )
  return values.find((value) => value !== undefined) ?? null
}

/** What a field can show: its translation, or else its original. */
function usableValues(
  model: string,
  name: string,
  field: FieldDefinition,
  { row, translations = {} }: TranslatedRow
): FieldValue[] {
  const values = isTranslatable(model, name)
    ? [translations[name], row[name]]
    : [row[name]]
  return values
    .map((value) => usableValue(field, value))
    .filter((value) => value !== undefined)
}

function mapValues<From, To>(
  values: Record<string, From>,
  map: (value: From, name: string) => To
): Record<string, To> {
  return Object.fromEntries(
    Object.entries(values).map(([name, value]) => [name, map(value, name)])
  )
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
  const items = content.blocks
    .flatMap(listsIn)
    .reduce((count, [, list]) => count + list.length, 0)
  let left = MAX_CONTENT_SIZE - (content.blocks.length + items) * BLOCK_ID_SIZE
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
  type: ContentTypeDefinition,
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
  const fields = checkFields(
    type,
    input.fields,
    "fields",
    publishing,
    errors,
    checkValue
  )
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

/**
 * `check` gives a field's value as it is stored. For a refused one, it adds the
 * errors and gives `undefined`.
 */
function checkFields<
  Field extends FieldDefinition | ListDefinition,
  Value extends BlockValues[string],
>(
  definition: { fields: Record<string, Field>; together?: string[][] },
  input: unknown,
  path: string,
  publishing: boolean,
  errors: ContentError[],
  check: (
    field: Field,
    value: unknown,
    path: string,
    errors: ContentError[]
  ) => Value | undefined
): Record<string, Value> {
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

  const result: Record<string, Value> = {}
  for (const [name, field] of known) {
    const value = check(field, values[name], `${path}.${name}`, errors)
    if (value === undefined) {
      continue
    }
    result[name] = value
    if (
      publishing &&
      field.required &&
      isEmpty(value) &&
      isInUse(definition, field, values)
    ) {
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
      const missing = group.filter((name) => isEmpty(result[name]))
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

function isEmpty(value: BlockValues[string] | undefined): boolean {
  return value === "" || (Array.isArray(value) && value.length === 0)
}

function checkValue(
  field: FieldDefinition,
  input: unknown,
  path: string,
  errors: ContentError[]
): FieldValue | undefined {
  const parsed = field.parse(input ?? field.empty)
  if ("problem" in parsed) {
    errors.push({ path, ...parsed.problem })
    return undefined
  }
  return parsed.value
}

/** `ids` has those of the blocks and items before it, and gets those of this one. */
function checkItems(
  list: ListDefinition,
  input: unknown,
  path: string,
  ids: Set<string>,
  publishing: boolean,
  errors: ContentError[]
): DraftItem[] | undefined {
  const items = input ?? []
  if (!Array.isArray(items)) {
    errors.push({
      path,
      code: "invalid_type",
      message: "This must be a list.",
    })
    return undefined
  }
  if (items.length > MAX_ITEMS) {
    errors.push({
      path,
      code: "too_many_items",
      message: `There can be at most ${MAX_ITEMS} here.`,
    })
    return undefined
  }
  const checked = items.flatMap((item: unknown, index): DraftItem[] => {
    if (!isRecord(item)) {
      errors.push({
        path: `${path}.${index}`,
        code: "invalid_type",
        message: "An item of a list must be an object.",
      })
      return []
    }
    const { id, path: ownPath } = checkId(item.id, index, path, ids, errors)
    refuseUnknownKeys(item, ["id", "fields", "translations"], ownPath, errors)
    const fields = checkFields(
      list,
      item.fields,
      `${ownPath}.fields`,
      publishing,
      errors,
      checkValue
    )
    return [
      {
        ...(id !== undefined && { id }),
        fields,
        translations: checkBlockTranslations(
          list,
          item.translations,
          fields,
          `${ownPath}.translations`,
          errors
        ),
      },
    ]
  })
  return checked.length === items.length ? checked : undefined
}

/**
 * Checks the id of a block or of an item. A refused one is left out of the paths,
 * and of the result; the position stands in.
 */
function checkId(
  input: unknown,
  index: number,
  parentPath: string,
  ids: Set<string>,
  errors: ContentError[]
): { id: string | undefined; path: string } {
  const id = isBlockId(input) ? input : undefined
  const path = `${parentPath}.${id ?? index}`
  if (id === undefined && input !== undefined && input !== null) {
    errors.push({
      path: `${path}.id`,
      code: "invalid_id",
      message: `An id must be a text of 1 to ${MAX_BLOCK_ID_LENGTH} characters.`,
    })
  }
  if (id !== undefined && ids.has(id)) {
    errors.push({
      path: `${path}.id`,
      code: "duplicate_id",
      message: "This id is there twice.",
    })
  }
  if (id !== undefined) {
    ids.add(id)
  }
  return { id, path }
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

  const { id, path } = checkId(block.id, index, "blocks", ids, errors)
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
    errors,
    (field: Definition["fields"][string], value, fieldPath) =>
      field.kind === "list"
        ? checkItems(field, value, fieldPath, ids, publishing, errors)
        : checkValue(field, value, fieldPath, errors)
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
