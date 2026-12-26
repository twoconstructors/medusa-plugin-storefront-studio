import { parseLink } from "./links"
import { parseRichText, type RichTextDocument } from "./rich-text"
import { isStorableText } from "./storable-text"

/** The kinds of a field with one value, in a column of its own. */
export type ValueKind =
  | "text"
  | "textarea"
  | "rich_text"
  | "boolean"
  | "image"
  | "link"
  | "select"

export type FieldKind = ValueKind | "list"

/** One of the values that a `select` can have, and what an editor calls it. */
export type SelectOption = { value: string; label: string }

/** A value as a draft and a column hold it. An empty text is `""`. */
export type FieldValue = string | boolean

/** An image as the Store API returns it. */
export type StoreImage = {
  url: string
  /** In the language of the answer, or else in the original. */
  alt: string
  /** Both `null` for an SVG that does not state them. */
  width: number | null
  height: number | null
}

/** By id. Has only images that exist. */
export type StoreImages = ReadonlyMap<string, StoreImage>

/** The value of a field that is not a list, as the Store API returns it. */
export type StoreValue =
  | string
  | boolean
  | RichTextDocument
  | { url: string }
  | StoreImage
  | null

/** An item of a list as the Store API returns it. */
export type StoreItem = { id: string; fields: Record<string, StoreValue> }

/** A value as the Store API returns it. */
export type StoreFieldValue = StoreValue | StoreItem[]

export type FieldProblem = {
  code:
    | "invalid_type"
    | "invalid_text"
    | "invalid_link"
    | "invalid_rich_text"
    | "invalid_option"
  message: string
}

/** A field with one value. */
export type FieldDefinition = {
  kind: ValueKind
  label?: string
  /** Must have a value to publish. A draft may leave it empty. */
  required: boolean
  /** The value of a field that nobody has filled in, also in a new block. */
  empty: FieldValue
  /** Only of a `select`. */
  options?: readonly SelectOption[]
  /** Checks a value that is not `null` and returns it as it is stored. */
  parse(value: unknown): { value: FieldValue } | { problem: FieldProblem }
  /** `undefined` for an image that is not one of `images`. */
  toStore(value: FieldValue, images: StoreImages): StoreValue | undefined
}

/**
 * A field of a block with several items. Each is a small block: it has an id,
 * fields and translations of its own, and a row in the table of the list.
 */
export type ListDefinition = {
  kind: "list"
  label?: string
  /** What to call one of its items, such as "Question". */
  itemLabel: string
  /** Must have an item to publish. */
  required: boolean
  /** The name of the model with a column for each field of an item. */
  model: string
  /** Of an item, which cannot have a list itself. */
  fields: Record<string, FieldDefinition>
}

type TextOptions = { label?: string; required?: boolean }

function textField(
  kind: ValueKind,
  { label, required = false }: TextOptions,
  parseText: (text: string) => ReturnType<FieldDefinition["parse"]>,
  toStore: FieldDefinition["toStore"]
): FieldDefinition {
  return {
    kind,
    label,
    required,
    empty: "",
    parse: (value) =>
      typeof value === "string"
        ? parseText(value)
        : { problem: { code: "invalid_type", message: "This must be a text." } },
    toStore,
  }
}

/** A text of only spaces is an empty one. */
export function plainText(
  text: string
): { value: string } | { problem: FieldProblem } {
  return isStorableText(text)
    ? { value: text.trim() === "" ? "" : text }
    : {
        problem: {
          code: "invalid_text",
          message: "This text has characters that cannot be saved.",
        },
      }
}

/** The helpers that describe a field in a definition. */
export const field = {
  text: (options: TextOptions = {}) =>
    textField("text", options, plainText, (value) => value),

  textarea: (options: TextOptions = {}) =>
    textField("textarea", options, plainText, (value) => value),

  richText: (options: TextOptions = {}) =>
    textField(
      "rich_text",
      options,
      (text) => {
        const result = parseRichText(text)
        return "value" in result
          ? result
          : { problem: { code: "invalid_rich_text", ...result } }
      },
      (value) =>
        value === "" ? null : (JSON.parse(String(value)) as RichTextDocument)
    ),

  link: (options: TextOptions = {}) =>
    textField(
      "link",
      options,
      (text) => {
        const link = text.trim() === "" ? "" : parseLink(text)
        return link !== null
          ? { value: link }
          : {
              problem: {
                code: "invalid_link",
                message:
                  "A link must start with https://, http://, a single /, mailto: or tel:.",
              },
            }
      },
      (value) => (value === "" ? null : { url: String(value) })
    ),

  /** The id of an image, which a storefront never sees. */
  image: (options: TextOptions = {}) =>
    textField("image", options, plainText, (value, images) =>
      value === "" ? null : images.get(String(value))
    ),

  boolean: (options: { label?: string } = {}): FieldDefinition => ({
    kind: "boolean",
    label: options.label,
    required: false,
    empty: false,
    parse: (value) =>
      typeof value === "boolean"
        ? { value }
        : {
            problem: {
              code: "invalid_type",
              message: "This must be true or false.",
            },
          },
    toStore: (value) => value,
  }),

  /** One of its options, and the first of them until another one is chosen. */
  select: ({
    label,
    options,
  }: {
    label?: string
    options: readonly [SelectOption, ...SelectOption[]]
  }): FieldDefinition => ({
    kind: "select",
    label,
    required: true,
    empty: options[0].value,
    options,
    parse: (value) =>
      typeof value === "string" &&
      options.some((option) => option.value === value)
        ? { value }
        : {
            problem: {
              code: "invalid_option",
              message: `This must be one of: ${options
                .map((option) => option.value)
                .join(", ")}.`,
            },
          },
    toStore: (value) => value,
  }),

  /** Only for a block, and with a model that no other list or block has. */
  list: ({
    label,
    itemLabel,
    required = false,
    model,
    fields,
  }: TextOptions &
    Pick<ListDefinition, "itemLabel" | "model" | "fields">): ListDefinition => ({
    kind: "list",
    label,
    itemLabel,
    required,
    model,
    fields,
  }),
}

/** Without a `select` and a `list`, which only their definition describes. */
const HELPERS: Partial<Record<FieldKind, () => FieldDefinition>> = {
  text: field.text,
  textarea: field.textarea,
  rich_text: field.richText,
  boolean: field.boolean,
  image: field.image,
  link: field.link,
}

/**
 * A text as a draft stores it in a field of the kind, for who has no definition.
 * `undefined` when it does not pass the field's check.
 */
export function storedText(kind: FieldKind, text: string): string | undefined {
  const parsed = HELPERS[kind]?.().parse(text)
  return parsed && "value" in parsed ? String(parsed.value) : undefined
}
