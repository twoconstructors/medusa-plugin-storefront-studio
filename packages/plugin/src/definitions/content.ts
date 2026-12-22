import type { Definition } from "./define"
import {
  plainText,
  type FieldProblem,
  type FieldValue,
  type StoreFieldValue,
} from "./fields"
import { isRecord } from "./is-record"
import { blockTypes } from "./registry"
import { isValidSlug, MAX_SLUG_LENGTH } from "./slug"
import { isStorableText } from "./storable-text"

/** Medusa's ids are about 30 long. Each error's path repeats the block's id. */
const MAX_BLOCK_ID_LENGTH = 100

export type FieldValues = Record<string, FieldValue>

export type DraftBlock = {
  /** Missing until the block is first saved. */
  id?: string
  type: string
  /** `null` for all languages. */
  locales: string[] | null
  fields: FieldValues
}

export type DraftContent = {
  title: string
  slug: string
  fields: FieldValues
  blocks: DraftBlock[]
}

export type ContentError = {
  /** Leads to the field, such as `blocks.<block id>.fields.heading`. */
  path: string
  code:
    | FieldProblem["code"]
    | "duplicate_id"
    | "incomplete_group"
    | "invalid_id"
    | "invalid_slug"
    | "required"
    | "slug_in_use"
    | "unknown_block"
    | "unknown_field"
  message: string
}

/** `content` is there only when there are no errors. */
export type ContentCheck =
  | { content: DraftContent; errors: [] }
  | { content: null; errors: ContentError[] }

/**
 * Checks the shape of a draft and returns it as it is stored, with every field
 * present. Missing required fields are allowed. Any other key than `title`,
 * `slug`, `fields` and `blocks` is refused, so a route takes `revision` off the
 * request's body first.
 */
export function checkDraft(type: Definition, input: unknown): ContentCheck {
  return checkContent(type, input, false)
}

/** Checks everything a live entry needs, and reports all problems at once. */
export function checkForPublish(
  type: Definition,
  input: unknown
): ContentCheck {
  return checkContent(type, input, true)
}

/**
 * The Store API form of a type's or a block's own fields, from its live row. A
 * value that does not pass its check is returned as an empty one. A translation
 * broken in Medusa's screen has to give the original instead: that comes with
 * the languages, in D3.
 */
export function toStoreFields(
  definition: Definition,
  row: Record<string, unknown>
): Record<string, StoreFieldValue> {
  const result: Record<string, StoreFieldValue> = {}
  for (const [name, field] of Object.entries(definition.fields)) {
    if (field.toStore) {
      const parsed = field.parse(row[name] ?? field.empty)
      result[name] = field.toStore("value" in parsed ? parsed.value : field.empty)
    }
  }
  return result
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
  refuseUnknownKeys(input, ["title", "slug", "fields", "blocks"], "", errors)
  const content: DraftContent = {
    title: checkTitle(input.title, publishing, errors),
    slug: checkSlug(input.slug, publishing, errors),
    fields: checkFields(type, input.fields, "fields", publishing, errors),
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

function checkSlug(
  input: unknown,
  publishing: boolean,
  errors: ContentError[]
): string {
  const slug = input ?? ""
  if (typeof slug !== "string") {
    errors.push({
      path: "slug",
      code: "invalid_type",
      message: "The address must be a text.",
    })
    return ""
  }
  if (slug === "") {
    if (publishing) {
      errors.push({
        path: "slug",
        code: "required",
        message: "Address is required.",
      })
    }
  } else if (!isValidSlug(slug)) {
    errors.push({
      path: "slug",
      code: "invalid_slug",
      message: `The address can have only lower-case letters a–z, digits and single hyphens between them, and at most ${MAX_SLUG_LENGTH} characters.`,
    })
  }
  return slug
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
  refuseUnknownKeys(block, ["id", "type", "locales", "fields"], path, errors)

  const locales = block.locales ?? null
  if (!isLocales(locales)) {
    errors.push({
      path: `${path}.locales`,
      code: "invalid_type",
      message: "Languages must be a list of language codes, or null for all.",
    })
  }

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

  return {
    ...(id !== undefined && { id }),
    type: definition.type,
    locales: isLocales(locales) ? locales : null,
    fields: checkFields(
      definition,
      block.fields,
      `${path}.fields`,
      publishing,
      errors
    ),
  }
}

function isBlockId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value !== "" &&
    value.length <= MAX_BLOCK_ID_LENGTH &&
    isStorableText(value)
  )
}

function isLocales(value: unknown): value is string[] | null {
  return (
    value === null ||
    (Array.isArray(value) &&
      value.every(
        (locale) =>
          typeof locale === "string" && locale !== "" && isStorableText(locale)
      ))
  )
}

/** Refused rather than dropped, so that a save never loses what was sent. */
function refuseUnknownKeys(
  input: Record<string, unknown>,
  known: string[],
  path: string,
  errors: ContentError[]
): void {
  for (const key of Object.keys(input)) {
    if (!known.includes(key)) {
      errors.push({
        path: path === "" ? key : `${path}.${key}`,
        code: "unknown_field",
        message: `There is no field "${key}" here.`,
      })
    }
  }
}

function labelOf(definition: Definition, name: string): string {
  const label = definition.fields[name].label ?? name.replace(/_/g, " ")
  return label.charAt(0).toUpperCase() + label.slice(1)
}
