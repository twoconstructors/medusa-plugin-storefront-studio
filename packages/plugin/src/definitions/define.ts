import type { FieldDefinition, ListDefinition } from "./fields"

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

/** Only a block can have a list: an item's row names the block that it is in. */
export type ContentTypeDefinition = Definition<FieldDefinition> & {
  /**
   * The kind of Medusa's record that each entry of the type describes. Such an
   * entry has no title, address or channels: those are the record's.
   */
  record?: "product"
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

/** The lists of a block, by the name of their field. */
export function listsOf({
  fields,
}: Pick<Definition, "fields">): [name: string, list: ListDefinition][] {
  return Object.entries(fields).flatMap(
    ([name, field]): [string, ListDefinition][] =>
      field.kind === "list" ? [[name, field]] : []
  )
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
  const label = fields[name].label ?? name.replace(/_/g, " ")
  return label.charAt(0).toUpperCase() + label.slice(1)
}
