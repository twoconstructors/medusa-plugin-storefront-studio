import { entryLink, parseFieldLink, parseTarget } from "./links"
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
  | "number"
  | "date"
  | "products"
  | "collection"
  | "entries"

export type FieldKind = ValueKind | "list"

/** One of the values that a `select` can have, and what an editor calls it. */
export type SelectOption = {
  value: string
  label: string
  /** What it does, for a form that has room for it. */
  description?: string
}

/** Another field beside it, and the value that this one has to have. */
export type FieldCondition = { field: string; value: string | boolean }

/** In one field. */
export const MAX_PRODUCTS = 100

/** In one field too. */
export const MAX_ENTRIES = 100

/**
 * Of a block, an item, a product and a collection. Medusa's ids are about 30 long.
 * Each error repeats the block's id in its path, and can have another in its message.
 */
export const MAX_ID_LENGTH = 100

/**
 * A value as a draft and a column hold it. An empty text is `""`. Chosen products
 * and entries are their ids, in order.
 */
export type FieldValue = string | boolean | number | string[]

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

/** Where the target of a link is now, and its name. */
export type StoreTarget = {
  url: string
  name: string
  /** Only of an entry: its address in the language. */
  slug?: string
}

/**
 * By the stored link, such as `page:sfentry_01…`. Has only targets to which a
 * visitor can be sent.
 */
export type StoreTargets = ReadonlyMap<string, StoreTarget>

/** What the values of one answer name, looked up before. */
export type StoreSources = { images: StoreImages; targets: StoreTargets }

/** A product or a collection of Medusa, which a storefront loads itself. */
export type StoreReference = { id: string }

/** An entry that another one names, in the language of the answer. */
export type StoreEntryReference = {
  id: string
  title: string
  slug: string
  /** Where its page is, as for a link. */
  url: string
}

/** The value of a field that is not a list, as the Store API returns it. */
export type StoreValue =
  | string
  | boolean
  | number
  | RichTextDocument
  | { url: string }
  | StoreImage
  | StoreReference
  | StoreReference[]
  | StoreEntryReference[]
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
    | "invalid_number"
    | "invalid_date"
    | "invalid_id"
    | "duplicate_id"
    | "too_many_items"
  message: string
}

/** The model of a join table, and its column with the ids. */
export type EntriesTable = { model: string; column: string }

/** A field with one value. */
export type FieldDefinition = {
  kind: ValueKind
  label?: string
  /** Only of a `number`: what it is for, below it in a form. */
  description?: string
  /** Must have a value to publish. A draft may leave it empty. */
  required: boolean
  /** The value of a field that nobody has filled in, also in a new block. */
  empty: FieldValue
  /** Only of a `select`. */
  options?: readonly SelectOption[]
  /** Only of a `number`: the smallest and the largest that it can be. */
  range?: { min: number; max: number }
  /** Only of an `entries`: the content type of all of them. */
  entryType?: string
  /**
   * Only of an `entries`: where the live ones are, with a row for each. It has the
   * columns `entry_id`, `rank` and this one for the id.
   */
  table?: EntriesTable
  /**
   * Only of a `date`: a publish that finds it empty fills in the day. No helper takes
   * it, as with `entryType`.
   */
  isPublishDay?: true
  /** Without its condition, a field is not required, checked in Medusa or returned. */
  onlyWhen?: FieldCondition
  /** Checks a value that is not `null` and returns it as it is stored. */
  parse(value: unknown): { value: FieldValue } | { problem: FieldProblem }
  /**
   * Only of a `text`: the link beside it whose target's name stands in for an empty
   * one. It is then not required. The plugin's menu has it, and no helper takes it.
   */
  nameOf?: string
  /** `undefined` for an image or a target of a link that is not in `sources`. */
  toStore(value: FieldValue, sources: StoreSources): StoreValue | undefined
}

/**
 * A field of a block or a content type with several items. Each is a small block:
 * it has an id, fields and translations of its own, and a row in the table of the
 * list. A store gives the model itself, and the registry has its name.
 */
export type ListDefinition<Model = string> = {
  kind: "list"
  label?: string
  /** What to call one of its items, such as "Question". */
  itemLabel: string
  /** Must have an item to publish. */
  required: boolean
  /** The model with a column for each field of an item, by its name. */
  model: Model
  /** Of an item, which cannot have a list itself. */
  fields: Record<string, FieldDefinition>
  /**
   * Makes the list a tree, in the order in which it is read: the `number` of an item
   * that says how deep it is. The first is at 0, and none is more than one deeper
   * than the one before it. Only the plugin's own lists can have it, so the helper
   * does not take it.
   */
  depthField?: string
}

type TextOptions = { label?: string; required?: boolean }

type ReferenceOptions = TextOptions & Pick<FieldDefinition, "onlyWhen">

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

const ID_TOO_LONG: { problem: FieldProblem } = {
  problem: {
    code: "invalid_id",
    message: `An id can have at most ${MAX_ID_LENGTH} characters.`,
  },
}

/** `what` is what an error calls one of them. */
const parseIds =
  (what: string, several: string, max: number) =>
  (value: unknown): ReturnType<FieldDefinition["parse"]> => {
    if (
      !Array.isArray(value) ||
      !value.every(
        (id): id is string =>
          typeof id === "string" && id.trim() !== "" && isStorableText(id)
      )
    ) {
      return {
        problem: {
          code: "invalid_type",
          message: `This must be a list of ${what} ids.`,
        },
      }
    }
    if (value.length > max) {
      return {
        problem: {
          code: "too_many_items",
          message: `There can be at most ${max} ${several} here.`,
        },
      }
    }
    if (value.some((id) => id.length > MAX_ID_LENGTH)) {
      return ID_TOO_LONG
    }
    const twice = value.find((id, index) => value.indexOf(id) !== index)
    return twice === undefined
      ? { value: [...value] }
      : {
          problem: {
            code: "duplicate_id",
            message: `The ${what} "${twice}" is there twice.`,
          },
        }
  }

/** Of a day such as `2027-01-31`, with the years that every browser can show. */
const DAY = /^[1-9]\d{3}-\d{2}-\d{2}$/

/** `Date` takes the 31st of June for the 1st of July. */
export function isDay(text: string): boolean {
  const date = new Date(`${text}T00:00:00Z`)
  return (
    DAY.test(text) &&
    !Number.isNaN(date.getTime()) &&
    date.toISOString().startsWith(text)
  )
}

/** The helpers that describe a field in a definition. */
export const field = {
  text: (options: TextOptions = {}) =>
    textField("text", options, plainText, String),

  textarea: (options: TextOptions = {}) =>
    textField("textarea", options, plainText, String),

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
        const link = text.trim() === "" ? "" : parseFieldLink(text)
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
      (value, { targets }) => {
        const link = String(value)
        if (link === "") {
          return null
        }
        if (!parseTarget(link)) {
          return { url: link }
        }
        const target = targets.get(link)
        return target && { url: target.url }
      }
    ),

  /** The id of an image, which a storefront never sees. */
  image: (options: TextOptions = {}) =>
    textField("image", options, plainText, (value, { images }) =>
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
    toStore: (value) => value === true,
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
    // A store's config can be JavaScript, or a list that is empty after a filter.
    // The check of its blocks refuses that, and names the field.
    empty: options?.[0]?.value ?? "",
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
    toStore: String,
  }),

  /** A whole number, and `default` until another one is chosen. */
  number: ({
    label,
    description,
    min,
    max,
    default: empty,
  }: {
    label?: string
    description?: string
    min: number
    max: number
    default: number
  }): FieldDefinition => ({
    kind: "number",
    label,
    description,
    required: true,
    empty,
    range: { min, max },
    parse: (value) =>
      typeof value === "number" &&
      Number.isInteger(value) &&
      value >= min &&
      value <= max
        ? { value }
        : {
            problem: {
              code: "invalid_number",
              message: `This must be a whole number from ${min} to ${max}.`,
            },
          },
    toStore: Number,
  }),

  /** A day without a time, as the text `2027-01-31`, which sorts by itself. */
  date: (options: TextOptions = {}) =>
    textField(
      "date",
      options,
      (text) => {
        const day = text.trim()
        return day === "" || isDay(day)
          ? { value: day }
          : {
              problem: {
                code: "invalid_date",
                message:
                  'This must be a day in the form "2027-01-31", from the year 1000.',
              },
            }
      },
      (value) => (value === "" ? null : String(value))
    ),

  /** Products of Medusa in an order, by their ids. */
  products: ({
    label,
    required = false,
    onlyWhen,
  }: ReferenceOptions = {}): FieldDefinition => ({
    kind: "products",
    label,
    required,
    empty: [],
    onlyWhen,
    parse: parseIds("product", "products", MAX_PRODUCTS),
    toStore: (ids) => (ids as string[]).map((id) => ({ id })),
  }),

  /** The id of a collection of Medusa. */
  collection: ({ onlyWhen, ...options }: ReferenceOptions = {}) => ({
    ...textField(
      "collection",
      options,
      (id) => (id.length > MAX_ID_LENGTH ? ID_TOO_LONG : plainText(id)),
      (value) => (value === "" ? null : { id: String(value) })
    ),
    onlyWhen,
  }),

  /** With a model that nothing else has. An item cannot have a list itself. */
  list: <Model>({
    label,
    itemLabel,
    required = false,
    model,
    fields,
  }: TextOptions &
    Pick<
      ListDefinition<Model>,
      "itemLabel" | "model" | "fields"
    >): ListDefinition<Model> => ({
    kind: "list",
    label,
    itemLabel,
    required,
    model,
    fields,
  }),
}

/**
 * The ids of entries of one content type, in order. A draft has the list, and what is
 * live is in a join table. Only the plugin's own content types can have it, so it is no
 * helper for a store.
 */
export const entriesField = ({
  label,
  entryType,
  table,
}: {
  label?: string
  entryType: string
  /** Every content type needs it. The admin does not know it. */
  table?: EntriesTable
}): FieldDefinition => ({
  kind: "entries",
  label,
  required: false,
  empty: [],
  entryType,
  table,
  parse: parseIds("entry", "entries", MAX_ENTRIES),
  /** Without those that a visitor cannot reach. */
  toStore: (ids, { targets }) =>
    (ids as string[]).flatMap((id): StoreEntryReference[] => {
      const target = targets.get(entryLink(entryType, id))
      return target?.slug === undefined
        ? []
        : [{ id, title: target.name, slug: target.slug, url: target.url }]
    }),
})

/** The day of the first publish, until another one is chosen. */
export const publishDayField = (
  options: { label?: string } = {}
): FieldDefinition => ({ ...field.date(options), isPublishDay: true })

/** Without those that only their definition describes, such as a `select`. */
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
