import type { FieldProblem } from "./fields"
import { isValidSlug, MAX_SLUG_LENGTH } from "./slug"

export type ContentError = {
  /** Leads to the field, such as `blocks.<block id>.fields.heading`. */
  path: string
  code:
    | FieldProblem["code"]
    | "changed_in_medusa"
    | "duplicate_locale"
    | "entry_in_use"
    | "incomplete_group"
    | "invalid_id"
    | "invalid_locale"
    | "invalid_slug"
    | "not_translatable"
    | "original_locale"
    | "required"
    | "slug_in_use"
    | "too_large"
    | "too_many_locales"
    | "unknown_block"
    | "unknown_channel"
    | "unknown_collection"
    | "unknown_field"
    | "unknown_image"
    | "unknown_locale"
    | "unknown_product"
  message: string
  /**
   * With `slug_in_use`: a live entry that has the address, and the sales channels
   * that it shares with this one, or `null` when both are in all of them.
   */
  used_by?: { title: string; sales_channel_ids: string[] | null }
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
      message: `The address can have only lower-case letters a–z, digits and single hyphens between them, and at most ${MAX_SLUG_LENGTH} characters.`,
    })
  }
  return slug
}

/** Refused rather than dropped, so that a save never loses what was sent. */
export function refuseUnknownKeys(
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
