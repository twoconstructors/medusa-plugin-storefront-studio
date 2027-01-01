import type { ContentTypeDefinition } from "./define"
import type { FieldProblem } from "./fields"
import { isSame, ownValue } from "./is-same"
import type { RecordKind } from "./records"
import { isValidSlug, MAX_SLUG_LENGTH } from "./slug"

export type ContentError = {
  /** Leads to the field, such as `blocks.<block id>.fields.heading`. */
  path: string
  code:
    | FieldProblem["code"]
    | `belongs_to_${RecordKind}`
    | "changed_in_medusa"
    | "disabled_block"
    | "duplicate_locale"
    | "ends_before_start"
    | "entry_in_use"
    | "hidden_address"
    | "incomplete_group"
    | "invalid_depth"
    | "invalid_locale"
    | "invalid_slug"
    | "not_in_future"
    | "not_in_type"
    | "not_translatable"
    | "nothing_to_copy"
    | "original_locale"
    | "required"
    | "slug_in_use"
    | "too_large"
    | "too_many_locales"
    | "unknown_block"
    | "unknown_category"
    | "unknown_channel"
    | "unknown_collection"
    | "unknown_entry"
    | "unknown_field"
    | "unknown_image"
    | "unknown_locale"
    | "unknown_page"
    | "unknown_product"
  message: string
  /**
   * With `slug_in_use`: a live entry that has the address, and the sales channels
   * that it shares with this one, or `null` when both are in all of them.
   */
  used_by?: {
    /** Missing in an answer from before this key. */
    id?: string
    title: string
    sales_channel_ids: string[] | null
  }
}

/** One check of some content: how strict it is, and what it has found. */
export type Check = {
  /**
   * A publish keeps nothing that a definition does not allow. It leaves out a
   * field that is gone, and refuses the rest.
   */
  isPublish: boolean
  errors: ContentError[]
  /** What a save keeps although its definition does not allow it any more. */
  warnings: ContentError[]
}

/**
 * Reports something that a definition does not allow. Returns whether it stays: a
 * save keeps what the stored draft has in the same place, with a warning, because
 * the definition can have changed since. The same is refused where it is new.
 */
export function staysAsStored(
  problem: ContentError,
  value: unknown,
  stored: unknown,
  { isPublish, errors, warnings }: Check
): boolean {
  const stays = !isPublish && stored !== undefined && isSame(value, stored)
  const problems = stays ? warnings : errors
  problems.push(problem)
  return stays
}

/**
 * The fields among these values that their definition does not have, and that stay
 * as the stored draft has them. `formOf` gives what of a value has to be the same.
 */
export function goneFields<Value>(
  values: Record<string, unknown>,
  known: string[],
  stored: Record<string, Value> | undefined,
  path: string,
  check: Check,
  formOf: (value: unknown) => unknown = (value) => value
): Record<string, Value> {
  if (check.isPublish) {
    return {}
  }
  const gone = Object.keys(values).filter((name) => !known.includes(name))
  return Object.fromEntries(
    gone.flatMap((name): [string, Value][] => {
      const kept = ownValue(stored, name)
      const stays = staysAsStored(
        unknownField(name, path),
        formOf(values[name]),
        formOf(kept),
        check
      )
      return stays && kept !== undefined ? [[name, kept]] : []
    })
  )
}

/** Checks the form of an address, which may be empty. */
export function checkSlug(
  input: unknown,
  path: string,
  errors: ContentError[]
): string {
  const slug = input ?? ""
  if (typeof slug !== "string") {
    errors.push({
      path,
      code: "invalid_type",
      message: "The address must be a text.",
    })
    return ""
  }
  if (slug !== "" && !isValidSlug(slug)) {
    errors.push({
      path,
      code: "invalid_slug",
      message: `The address can have only lower-case letters a–z, digits and single hyphens between them, with single slashes between its parts, and at most ${MAX_SLUG_LENGTH} characters.`,
    })
  }
  return slug
}

/**
 * Refuses what the entries of a type cannot have, such as an address. `filled`
 * tells for each key whether there is something in it.
 */
export function refuseNotInType(
  { record }: ContentTypeDefinition,
  filled: Record<string, boolean>,
  path: string,
  errors: ContentError[]
): void {
  for (const [key, isFilled] of Object.entries(filled)) {
    if (isFilled) {
      errors.push({
        path: path === "" ? key : `${path}.${key}`,
        ...(record === undefined
          ? {
              code: "not_in_type",
              message: "Content of this type cannot have this.",
            }
          : {
              code: `belongs_to_${record}` as const,
              message: `This belongs to the ${record}. Change it there.`,
            }),
      })
    }
  }
}

/**
 * For the keys that all content has, whatever its definition. An unknown one is
 * refused rather than dropped, so that a save never loses what was sent.
 */
export function refuseUnknownKeys(
  input: Record<string, unknown>,
  known: string[],
  path: string,
  errors: ContentError[]
): void {
  for (const key of Object.keys(input)) {
    if (!known.includes(key)) {
      errors.push(unknownField(key, path))
    }
  }
}

const unknownField = (name: string, path: string): ContentError => ({
  path: path === "" ? name : `${path}.${name}`,
  code: "unknown_field",
  message: `There is no field "${name}" here.`,
})
