import type {
  FieldDescription,
  FieldKind,
  SelectOption,
} from "../../../definitions"
import {
  entriesField,
  field,
  type FieldDefinition,
  type FieldProblem,
  type ValueKind,
} from "../../../definitions/fields"
import { isRecord } from "../../../definitions/is-record"
import { MAX_ITEMS } from "../../../definitions/items"

/** The definition of a field again, from what the content API tells of it. */
const DEFINITIONS: Record<
  ValueKind,
  (description: FieldDescription) => FieldDefinition
> = {
  text: () => field.text(),
  textarea: () => field.textarea(),
  rich_text: () => field.richText(),
  link: () => field.link(),
  image: () => field.image(),
  boolean: () => field.boolean(),
  date: () => field.date(),
  entries: ({ entry_type = "" }) => entriesField({ entryType: entry_type }),
  products: () => field.products(),
  collection: () => field.collection(),
  select: ({ options = [] }) =>
    field.select({ options: options as [SelectOption, ...SelectOption[]] }),
  number: ({ min = -Infinity, max = Infinity, default: empty = 0 }) =>
    field.number({ min, max, default: empty }),
}

/**
 * Why a value does not fit its field, as the server's own check says it. That
 * happens when the definition changed after the value was stored. A missing value
 * is an empty one, which always fits.
 */
export function misfitOf(
  description: FieldDescription,
  value: unknown
): FieldProblem | undefined {
  if (value === undefined || value === null) {
    return undefined
  }
  const { kind } = description
  if (kind !== "list") {
    const parsed = DEFINITIONS[kind](description).parse(value)
    return "problem" in parsed ? parsed.problem : undefined
  }
  if (!isListOfItems(value)) {
    return { code: "invalid_type", message: "This must be a list." }
  }
  return value.length > MAX_ITEMS
    ? {
        code: "too_many_items",
        message: `There can be at most ${MAX_ITEMS} here.`,
      }
    : undefined
}

/** The same for a kind that needs no more of its definition. */
export const misfitOfKind = (
  kind: "date",
  value: unknown
): FieldProblem | undefined => {
  const parsed = field[kind]().parse(value)
  return "problem" in parsed ? parsed.problem : undefined
}

const isListOfItems = (value: unknown): value is unknown[] =>
  Array.isArray(value) && value.every(isRecord)

/** What is typed into, and so shows any text and any number. */
const INPUTS: readonly FieldKind[] = ["text", "textarea", "link", "number"]

/**
 * Whether a value does not fit in such a way that not even the field's control can
 * show it, such as a text in a switch. It then stands above the control, which is
 * empty.
 */
export function isUnshowable(
  description: FieldDescription,
  value: unknown
): boolean {
  const { kind } = description
  const isEmpty = value === "" || (Array.isArray(value) && value.length === 0)
  if (isEmpty || misfitOf(description, value) === undefined) {
    return false
  }
  if (INPUTS.includes(kind)) {
    return typeof value !== "string" && typeof value !== "number"
  }
  return kind === "list"
    ? !isListOfItems(value)
    : kind === "products" || kind === "entries"
      ? !(Array.isArray(value) && value.every((id) => typeof id === "string"))
      : true
}
