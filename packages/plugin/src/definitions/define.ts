import type { FieldDefinition } from "./fields"

export type Definition = {
  type: string
  label: string
  /** The name of the model with a column for each field. */
  model: string
  fields: Record<string, FieldDefinition>
  /** Groups of fields that are all filled in or all empty when published. */
  together?: string[][]
}

type DefinitionOf<Fields extends Definition["fields"]> = Definition & {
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
