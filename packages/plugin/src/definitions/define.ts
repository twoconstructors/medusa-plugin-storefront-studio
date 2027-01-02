import type { EntriesTable, FieldDefinition, ListDefinition } from "./fields"
import type { RecordKind } from "./records"

export type Definition<Field = FieldDefinition | ListDefinition> = {
  type: string
  label: string
  /** Says in one sentence what it is for, where an editor chooses it. */
  description?: string
  /** The name of the model with a column for each field that is not a list. */
  model: string
  fields: Record<string, Field>
  /** Groups of fields that are all filled in or all empty when published. */
  together?: string[][]
}

/** The rows of the items in its lists name no block. */
export type ContentTypeDefinition = Definition & {
  /**
   * Whether its entries have a title, an address and sales channels of their own.
   * Without them, these are empty in every draft.
   */
  isAddressed: boolean
  hasBlocks: boolean
  /** The kind of Medusa's record that each entry of the type describes. */
  record?: RecordKind
  /**
   * The role of the placement that is made with each entry and stays as long as
   * it. There is one such entry for each sales channel, and one for all others.
   */
  role?: string
  /**
   * There is one such entry for each place too, which is a part of the role: that of
   * a menu is `menu:header`. The option `menus` has the places.
   */
  hasPlaces?: true
  /** Whether the one for all other channels can be deleted, as any other can. */
  canLoseDefault?: true
  /**
   * Its entries have a title without an address: a name for editors, which is the
   * same in every language and which no store route returns.
   */
  isNamed?: true
  /** The fields that the admin's list has of each draft. None for most types. */
  listed?: string[]
  /** Only of a type that a store defines. The plugin has words for its own. */
  ofStore?: {
    /** What editors call several of its entries. */
    plural: string
    /** Where a storefront has their pages, with `:slug` for the address. */
    path: string
  }
}

type DefinitionOf<Fields extends Definition["fields"]> = Definition<
  Fields[keyof Fields]
> & {
  fields: Fields
  together?: (keyof Fields & string)[][]
}

/**
 * Describes a block or a content type. Its checks and its Store API form are
 * derived from this. Which fields are translatable is read from the model.
 */
export function define<Fields extends Definition["fields"]>(
  definition: DefinitionOf<Fields>
): DefinitionOf<Fields> {
  return definition
}

/** The lists of a content type or a block, by the name of their field. */
export function listsOf({
  fields,
}: Pick<Definition, "fields">): [name: string, list: ListDefinition][] {
  return Object.entries(fields).flatMap(
    ([name, field]): [string, ListDefinition][] =>
      field.kind === "list" ? [[name, field]] : []
  )
}

/** The fields of a content type whose live entries are in a join table, by name. */
export function joinsOf({
  fields,
}: Pick<Definition, "fields">): [
  name: string,
  join: EntriesTable & { entryType: string },
][] {
  return Object.entries(fields).flatMap(
    ([name, field]): ReturnType<typeof joinsOf> =>
      field.kind !== "list" && field.table && field.entryType !== undefined
        ? [[name, { ...field.table, entryType: field.entryType }]]
        : []
  )
}

/** The names of the fields with products, whose live ones are in a table of their own. */
export function productFieldsOf({ fields }: Pick<Definition, "fields">): string[] {
  return Object.entries(fields).flatMap(([name, { kind }]) =>
    kind === "products" ? [name] : []
  )
}

/** `undefined` when there is no such list any more, or no such definition. */
export function listNamed(
  definition: Pick<Definition, "fields"> | undefined,
  name: string
): ListDefinition | undefined {
  const field = definition?.fields[name]
  return field?.kind === "list" ? field : undefined
}

/**
 * Whether a field counts beside the `values` of the others, which can be broken. A
 * field without a condition always does.
 */
export function isInUse(
  { fields }: Pick<Definition, "fields">,
  field: FieldDefinition | ListDefinition,
  values: Record<string, unknown>
): boolean {
  const condition = field.kind === "list" ? undefined : field.onlyWhen
  const other = condition && fields[condition.field]
  if (!other || other.kind === "list") {
    return true
  }
  const parsed = other.parse(values[condition.field] ?? other.empty)
  const value = "value" in parsed ? parsed.value : other.empty
  return value === condition.value
}

/** A field's label, made from its name when the definition has none. */
export function labelOf(
  { fields }: { fields: Record<string, { label?: string }> },
  name: string
): string {
  const label = fields[name]?.label ?? name.replace(/_/g, " ")
  return label.charAt(0).toUpperCase() + label.slice(1)
}
