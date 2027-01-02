import { normalizeLocale } from "@medusajs/framework/utils"
import {
  checkSlug,
  goneFields,
  refuseNotInType,
  refuseUnknownKeys,
  staysAsStored,
  type Check,
  type ContentError,
} from "./checks"
import {
  isInUse,
  labelOf,
  type ContentTypeDefinition,
  type Definition,
} from "./define"
import {
  MAX_ID_LENGTH,
  plainText,
  type FieldDefinition,
  type FieldValue,
  type ListDefinition,
  type StoreFieldValue,
  type StoreSources,
  type StoreValue,
} from "./fields"
import { isRecord } from "./is-record"
import { ownValue } from "./is-same"
import { isItems, listsIn, MAX_ITEMS } from "./items"
import { entryLink, parseTarget } from "./links"
import { isLocaleCode, ORIGINAL } from "./locales"
import { blockTypesOf, isDisabled, isTranslatable } from "./registry"
import { isStorableText } from "./storable-text"
import {
  checkBlockTranslations,
  checkEntryTranslations,
  titleField,
  type EntryTranslation,
  type TranslatedFields,
  type Translations,
} from "./translations"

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

/** Of an item of a list. */
export type FieldValues = Record<string, FieldValue>

/** An item of a list, which is shown wherever its entry or its block is. */
export type DraftItem = {
  /** Missing until the item is first saved. */
  id?: string
  fields: FieldValues
  translations: Translations<TranslatedFields>
}

/** Of an entry or of a block, which can have lists too. */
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
  fields: BlockValues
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

/**
 * `content` is there only when there are no errors. `warnings` are about what is
 * kept in it, or would be, although its definition does not allow it any more.
 */
export type ContentCheck = { warnings: ContentError[] } & (
  | { content: DraftContent; errors: [] }
  | { content: null; errors: ContentError[] }
)

/**
 * Checks the shape of a draft and returns it as it is stored, with every field
 * present. Missing required fields are allowed. Any other key than those of
 * `DraftContent` is refused, so a route takes `revision` off the request's body
 * first. The size is checked here only, because a publish stores what was saved.
 *
 * `stored` is the draft that this one replaces. What it has already, in the same
 * block or item, stays with a warning when its definition is gone or has changed.
 * It also may have blocks of a type that is switched off.
 */
export function checkDraft(
  type: ContentTypeDefinition,
  input: unknown,
  stored?: StoredContent
): ContentCheck {
  const checked = checkContent(type, input, stored, false)
  if (checked.content && isTooLarge(checked.content)) {
    return {
      content: null,
      warnings: checked.warnings,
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
 * Whether its channels exist and its slug is free, only the database knows. What
 * is in a field that is gone is not in the `content` that this gives.
 */
export function checkForPublish(
  type: ContentTypeDefinition,
  input: unknown
): ContentCheck {
  return checkContent(type, input, undefined, true)
}

/**
 * The Store API form of a type's or a block's own fields, from its live row and
 * the texts that Medusa has for it in the language of the answer. A translation
 * that is missing, or that was broken in Medusa's screen, gives the original, and
 * an original that does not pass its check an empty value. So does an image that
 * does not exist, a link whose target a visitor cannot reach, and a field that does
 * not count beside the others. `sources` has what `storeImageIds` and
 * `storeLinks` name, as far as it can be shown.
 */
export function toStoreFields(
  definition: Pick<Definition, "model" | "fields">,
  row: Record<string, unknown>,
  sources: StoreSources,
  translations: Record<string, unknown> = {},
  items: ListRows = {}
): Record<string, StoreFieldValue> {
  return mapValues(definition.fields, (field, name) =>
    field.kind === "list"
      ? (items[name] ?? []).map((item) => ({
          id: String(item.row.id),
          fields: mapValues(field.fields, (itemField, itemName) =>
            toStoreValue(field, itemName, itemField, item, sources)
          ),
        }))
      : toStoreValue(definition, name, field, { row, translations }, sources)
  )
}

/** The ids of the images that `toStoreFields` needs, also of those that are gone. */
export const storeImageIds = (...content: StoreContent): string[] =>
  storeTexts("image", ...content)

/**
 * The links with a target that `toStoreFields` needs, also to one that is gone, and
 * one for each entry that a field names.
 */
export const storeLinks = (...content: StoreContent): string[] =>
  [
    ...usableLinks(...content).filter((link) => parseTarget(link)),
    ...entryLinks(...content),
  ]

/** Not in lists, whose items have no such fields. */
const entryLinks = (...[{ fields }, row]: StoreContent): string[] =>
  Object.entries(fields).flatMap(([name, field]) => {
    if (field.kind !== "entries" || field.entryType === undefined) {
      return []
    }
    const { entryType } = field
    return [usableValue(field, row[name]) ?? []]
      .flat()
      .map((id) => entryLink(entryType, String(id)))
  })

/** Every link that they can show: a translation comes before its original. */
export const usableLinks = (...content: StoreContent): string[] =>
  storeTexts("link", ...content)

type StoreContent = [
  definition: Pick<Definition, "model" | "fields">,
  row: Record<string, unknown>,
  translations?: Record<string, unknown>,
  items?: ListRows,
]

/** What the fields of a kind can show, in translations and originals. */
function storeTexts(
  kind: "image" | "link",
  ...[{ model, fields }, row, translations = {}, items = {}]: StoreContent
): string[] {
  return Object.entries(fields).flatMap(([name, field]) => {
    if (field.kind === "list") {
      return (items[name] ?? []).flatMap((item) =>
        storeTexts(kind, field, item.row, item.translations)
      )
    }
    return field.kind === kind
      ? usableValues(model, name, field, { row, translations }).map(String)
      : []
  })
}

/** A live row, with the texts that Medusa has for it in the answer's language. */
export type TranslatedRow = {
  row: Record<string, unknown>
  translations?: Record<string, unknown>
}

/** The rows of the items in their order, by the name of the list. */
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
  sources: StoreSources
): StoreValue {
  const usable = isInUse(definition, field, row.row)
    ? usableValues(definition.model, name, field, row)
    : []
  const values = [...usable, field.empty].map((value) =>
    field.toStore(value, sources)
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
  const items = [content, ...content.blocks]
    .flatMap((owner) => listsIn(owner))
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
  stored: StoredContent | undefined,
  isPublish: boolean
): ContentCheck {
  if (!isRecord(input)) {
    return {
      content: null,
      warnings: [],
      errors: [
        { path: "", code: "invalid_type", message: "Content must be an object." },
      ],
    }
  }

  const check: Check = { isPublish, errors: [], warnings: [] }
  const { errors, warnings } = check
  refuseUnknownKeys(
    input,
    ["title", "slug", "sales_channel_ids", "fields", "translations", "blocks"],
    "",
    errors
  )
  const needsOwn = isPublish && type.isAddressed
  const title = checkTitle(
    input.title,
    isPublish && (type.isAddressed || type.isNamed === true),
    errors
  )
  const slug = checkSlug(input.slug, "slug", errors)
  if (needsOwn && (input.slug ?? "") === "") {
    errors.push({
      path: "slug",
      code: "required",
      message: "Address is required.",
    })
  }
  const sales_channel_ids = checkChannels(input.sales_channel_ids, check)
  if (!type.isAddressed) {
    refuseNotInType(
      type,
      {
        title: title !== "" && !type.isNamed,
        slug: slug !== "",
        sales_channel_ids: sales_channel_ids !== null,
      },
      "",
      errors
    )
  }
  /** Of all items and blocks, because an id cannot be there twice. */
  const ids = new Set<string>()
  const fields = checkFields(
    type,
    input.fields,
    stored?.fields,
    "fields",
    check,
    checkValueOrItems(ids)
  )
  checkKeptIds(fields, stored?.fields, "fields", ids, errors)
  const translations = checkEntryTranslations(
    type,
    input.translations,
    { title, fields },
    stored?.translations,
    check
  )
  const blocks = checkBlocks(type, input.blocks, stored?.blocks, ids, check)
  const content: DraftContent = {
    title,
    slug,
    sales_channel_ids,
    fields,
    translations,
    blocks,
  }
  return errors.length > 0
    ? { content: null, errors, warnings }
    : { content, errors: [], warnings }
}

function checkTitle(
  input: unknown,
  isRequired: boolean,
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
  if (isRequired && parsed.value === "") {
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
  { isPublish, errors }: Check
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
  if (isPublish && ids?.length === 0) {
    errors.push(NO_CHANNEL)
  }
  return ids && [...new Set(ids)]
}

/**
 * `checkOne` gives a field's value as it is stored, and gets the one that the
 * stored draft has. For a refused one, it adds the errors and gives `undefined`.
 */
function checkFields<
  Field extends FieldDefinition | ListDefinition,
  Value extends BlockValues[string],
>(
  definition: { fields: Record<string, Field>; together?: string[][] },
  input: unknown,
  stored: Record<string, Value> | undefined,
  path: string,
  check: Check,
  checkOne: (
    field: Field,
    value: unknown,
    stored: Value | undefined,
    path: string,
    check: Check
  ) => Value | undefined
): Record<string, Value> {
  const { isPublish, errors } = check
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
  const result = goneFields(
    values,
    known.map(([name]) => name),
    stored,
    path,
    check
  )
  for (const [name, field] of known) {
    const value = checkOne(
      field,
      values[name],
      ownValue(stored, name),
      `${path}.${name}`,
      check
    )
    if (value === undefined) {
      continue
    }
    result[name] = value
    if (
      isPublish &&
      field.required &&
      isEmpty(value) &&
      isInUse(definition, field, values) &&
      !hasTargetsName(field, values)
    ) {
      errors.push({
        path: `${path}.${name}`,
        code: "required",
        message: `${labelOf(definition, name)} is required.`,
      })
    }
  }

  if (isPublish) {
    for (const group of definition.together ?? []) {
      // A refused value is not in `result`. It was filled in, so the others of
      // its group are still needed.
      const missing = group.filter((name) => isEmpty(result[name]))
      if (missing.length < group.length) {
        for (const name of missing) {
          if (definition.fields[name]?.required) {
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

/** Whether the name of what a link beside it leads to stands in for the field. */
const hasTargetsName = (
  field: FieldDefinition | ListDefinition,
  values: Record<string, unknown>
): boolean =>
  field.kind !== "list" &&
  field.nameOf !== undefined &&
  parseTarget(values[field.nameOf]) !== undefined

function isEmpty(value: BlockValues[string] | undefined): boolean {
  return value === "" || (Array.isArray(value) && value.length === 0)
}

function checkValue<Stored>(
  field: FieldDefinition,
  input: unknown,
  stored: Stored | undefined,
  path: string,
  check: Check
): FieldValue | Stored | undefined {
  const value = input ?? field.empty
  const parsed = field.parse(value)
  if ("value" in parsed) {
    return parsed.value
  }
  return staysAsStored({ path, ...parsed.problem }, value, stored, check)
    ? stored
    : undefined
}

/** For `checkFields` of what can have lists. `ids` is as for `checkItems`. */
const checkValueOrItems =
  (ids: Set<string>) =>
  (
    field: FieldDefinition | ListDefinition,
    value: unknown,
    stored: BlockValues[string] | undefined,
    path: string,
    check: Check
  ): BlockValues[string] | undefined =>
    field.kind === "list"
      ? checkItems(field, value, stored, path, ids, check)
      : checkValue(field, value, stored, path, check)

/**
 * `stored` is what the stored draft has in the field, which can have been one of
 * another kind. `ids` has those of the blocks and items before it, and gets those
 * of this one.
 */
function checkItems(
  list: ListDefinition,
  input: unknown,
  stored: BlockValues[string] | undefined,
  path: string,
  ids: Set<string>,
  check: Check
): BlockValues[string] | undefined {
  const items = input ?? []
  const stays = (problem: ContentError) =>
    staysAsStored(problem, items, stored, check)
  if (!Array.isArray(items)) {
    return stays({
      path,
      code: "invalid_type",
      message: "This must be a list.",
    })
      ? stored
      : undefined
  }
  if (items.length > MAX_ITEMS) {
    return stays({
      path,
      code: "too_many_items",
      message: `There can be at most ${MAX_ITEMS} here.`,
    })
      ? stored
      : undefined
  }
  const { errors } = check
  const before = new Map(
    isItems(stored) ? stored.map((item) => [item.id, item]) : []
  )
  let staysWhole = false
  const checked = items.flatMap((item: unknown, index): DraftItem[] => {
    if (!isRecord(item)) {
      // Such as a product, from when the field had those.
      staysWhole = stays({
        path: `${path}.${index}`,
        code: "invalid_type",
        message: "An item of a list must be an object.",
      })
      return []
    }
    const { id, path: ownPath } = checkId(item.id, index, path, ids, errors)
    const storedItem = id === undefined ? undefined : before.get(id)
    refuseUnknownKeys(item, ["id", "fields", "translations"], ownPath, errors)
    const fields = checkFields(
      list,
      item.fields,
      storedItem?.fields,
      `${ownPath}.fields`,
      check,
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
          storedItem?.translations,
          `${ownPath}.translations`,
          check
        ),
      },
    ]
  })
  if (checked.length === items.length) {
    checkDepths(list, checked, path, errors)
    return checked
  }
  return staysWhole ? stored : undefined
}

/** Refuses an item of a tree that is not below the one before it, or beside it. */
function checkDepths(
  { depthField }: ListDefinition,
  items: DraftItem[],
  path: string,
  errors: ContentError[]
): void {
  if (depthField === undefined) {
    return
  }
  let deepest = 0
  items.forEach(({ id, fields }, index) => {
    // Without one, it was refused, and nothing is known of those below it.
    const depth = Number(fields[depthField] ?? MAX_ITEMS)
    if (fields[depthField] !== undefined && depth > deepest) {
      errors.push({
        path: `${path}.${id ?? index}.fields.${depthField}`,
        code: "invalid_depth",
        message:
          index === 0
            ? "The first item cannot be below another one."
            : "An item can be only one level below the one before it.",
      })
    }
    deepest = depth + 1
  })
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
      message: `An id must be a text of 1 to ${MAX_ID_LENGTH} characters.`,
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
  type: ContentTypeDefinition,
  input: unknown,
  stored: StoredBlock[] = [],
  ids: Set<string>,
  check: Check
): DraftBlock[] {
  const blocks = input ?? []
  if (!Array.isArray(blocks)) {
    check.errors.push({
      path: "blocks",
      code: "invalid_type",
      message: "Blocks must be a list.",
    })
    return []
  }
  const before = new Map(stored.map((block) => [block.id, block]))
  if (!type.hasBlocks && !check.isPublish) {
    // Those from when the type had blocks stay until they are taken out. A publish
    // refuses each of them below.
    const isStored = (block: unknown) =>
      isRecord(block) &&
      typeof block.id === "string" &&
      before.get(block.id)?.type === block.type
    if (!blocks.every(isStored)) {
      refuseNotInType(type, { blocks: true }, "", check.errors)
      return []
    }
  }
  const definitions = blockTypesOf(type.type)
  return blocks.flatMap((block: unknown, index) => {
    const checked = checkBlock(block, index, definitions, before, ids, check)
    return checked ? [checked] : []
  })
}

/** `before` has the blocks of the stored draft, by their ids. */
function checkBlock(
  block: unknown,
  index: number,
  /** Those that the entry can have. */
  definitions: ReadonlyMap<string, Definition>,
  before: Map<string | undefined, StoredBlock>,
  ids: Set<string>,
  check: Check
): DraftBlock | null {
  const { errors } = check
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
  const sameId = id === undefined ? undefined : before.get(id)
  // Under another type, it is a new block.
  const stored = sameId?.type === block.type ? sameId : undefined
  const definition = definitions.get(block.type)
  if (!definition) {
    return keepBlock(block, stored, path, ids, check)
  }
  if (!stored && !check.isPublish && isDisabled(block.type)) {
    errors.push({
      path: `${path}.type`,
      code: "disabled_block",
      message: `Blocks of type "${block.type}" are switched off, so no new one can be added.`,
    })
  }

  const fields = checkFields(
    definition,
    block.fields,
    stored?.fields,
    `${path}.fields`,
    check,
    checkValueOrItems(ids)
  )
  checkKeptIds(fields, stored?.fields, `${path}.fields`, ids, errors)
  return {
    ...(id !== undefined && { id }),
    type: definition.type,
    locales,
    fields,
    translations: checkBlockTranslations(
      definition,
      block.translations,
      fields,
      stored?.translations,
      `${path}.translations`,
      check
    ),
  }
}

/** A block of a type that is gone stays when all of it is as it is stored. */
function keepBlock(
  { id, type, locales, fields, translations }: Record<string, unknown>,
  stored: StoredBlock | undefined,
  path: string,
  ids: Set<string>,
  check: Check
): DraftBlock | null {
  const kept = stored && {
    id: stored.id,
    type: stored.type,
    locales: stored.locales ?? null,
    fields: stored.fields,
    translations: stored.translations ?? {},
  }
  const stays = staysAsStored(
    {
      path: `${path}.type`,
      code: "unknown_block",
      message: `There is no block of type "${type}".`,
    },
    {
      id,
      type,
      locales: locales ?? null,
      fields: fields ?? {},
      translations: translations ?? {},
    },
    kept,
    check
  )
  if (!stays || !kept) {
    return null
  }
  checkKeptIds(kept.fields, kept.fields, `${path}.fields`, ids, check.errors)
  return kept
}

/**
 * Takes the ids of the items in lists that stay as a whole, because there is no
 * definition for them any more. The other lists have been checked item by item.
 */
function checkKeptIds(
  fields: BlockValues,
  stored: BlockValues | undefined,
  path: string,
  ids: Set<string>,
  errors: ContentError[]
): void {
  for (const [name, items] of listsIn({ fields })) {
    if (items === stored?.[name]) {
      items.forEach((item, index) =>
        checkId(item.id, index, `${path}.${name}`, ids, errors)
      )
    }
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
    value.length <= MAX_ID_LENGTH &&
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
