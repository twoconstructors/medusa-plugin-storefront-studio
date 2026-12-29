import type { InferTypeOf } from "@medusajs/framework/types"
import { isRecord } from "../../definitions/is-record"
import { isStorableText } from "../../definitions/storable-text"
import { InvalidFormError, type FormError } from "./errors"
import type { StorefrontStudioFormSubmission } from "./models"

export type FormMessageRow = InferTypeOf<typeof StorefrontStudioFormSubmission>

/** The most characters that each field can have, as a browser counts them. */
export const MAX_LENGTHS = { name: 200, email: 254, message: 5000 }

type FieldName = keyof typeof MAX_LENGTHS

const FIELDS = Object.keys(MAX_LENGTHS) as FieldName[]

/** What a visitor filled in, as it is stored. */
export type FormFields = Record<FieldName, string>

/** The form that a message was sent through, as it was then. */
export type FormPlace = Pick<
  FormMessageRow,
  | "entry_id"
  | "entry_type"
  | "entry_title"
  | "block_id"
  | "locale"
  | "sales_channel_id"
>

export type NewFormMessage = FormPlace & FormFields

/**
 * One address and nothing around it. Whether it exists is only known once
 * something is sent there, so this stays wide and takes letters of any language.
 */
const EMAIL = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+$/

/**
 * Checks what was sent, and names everything that is wrong at once. Refuses a
 * field that the form does not have: nobody would ever read what is in it.
 */
export function parseFormFields(input: unknown): FormFields {
  const values = isRecord(input) ? input : {}
  // Only some of them, so that the answer is never much larger than the request.
  const errors: FormError[] = Object.keys(values)
    .filter((key) => !FIELDS.some((name) => name === key))
    .slice(0, 10)
    .map((key) => ({
      path: key.slice(0, 100),
      code: "unknown_field",
      message: "The form has no such field.",
    }))
  const parse = (name: FieldName): string => {
    const value = values[name] ?? ""
    // A form that is sent without a script has "\r\n" for each line break, which
    // `maxlength` counts as one character.
    const text =
      typeof value === "string" ? value.trim().replace(/\r\n?/g, "\n") : ""
    const problem = problemOf(name, value, text)
    if (problem) {
      errors.push({ path: name, ...problem })
    }
    return text
  }
  const fields = {
    // On one line, because it is shown on one.
    name: parse("name").replace(/\s+/g, " "),
    email: parse("email"),
    message: parse("message"),
  }
  if (errors.length > 0) {
    throw new InvalidFormError(errors)
  }
  return fields
}

function problemOf(
  name: FieldName,
  value: unknown,
  text: string
): Omit<FormError, "path"> | undefined {
  if (typeof value !== "string") {
    return { code: "invalid_type", message: "This must be a text." }
  }
  if (text === "") {
    return { code: "required", message: "This is required." }
  }
  if (text.length > MAX_LENGTHS[name]) {
    return {
      code: "too_long",
      message: `This can have at most ${MAX_LENGTHS[name]} characters.`,
    }
  }
  if (!isStorableText(text)) {
    return {
      code: "invalid_text",
      message: "This text has characters that cannot be saved.",
    }
  }
  if (name === "email" && !isEmail(text)) {
    return {
      code: "invalid_email",
      message: "This must be an email address, such as name@example.com.",
    }
  }
  return undefined
}

function isEmail(text: string): boolean {
  const domain = text.split("@").at(-1) ?? ""
  return (
    EMAIL.test(text) &&
    domain.includes(".") &&
    domain.split(".").every((part) => part !== "")
  )
}
