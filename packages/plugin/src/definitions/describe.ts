import { labelOf, type Definition } from "./define"
import type { FieldKind, SelectOption } from "./fields"
import { isTranslatable } from "./translatable"

export type FieldDescription = {
  name: string
  kind: FieldKind
  label: string
  required: boolean
  translatable: boolean
  /** Only of a `select`. A new block has the first one. */
  options?: readonly SelectOption[]
}

/** What a form is built from. It has no models and no functions. */
export type DefinitionDescription = {
  type: string
  label: string
  description: string | null
  /** In the order of the definition. */
  fields: FieldDescription[]
  /** Groups of fields that are all filled in or all empty when published. */
  together: string[][]
}

/** The form of a definition that the admin API returns. */
export function describeDefinition(
  definition: Definition
): DefinitionDescription {
  return {
    type: definition.type,
    label: definition.label,
    description: definition.description ?? null,
    fields: Object.entries(definition.fields).map(
      ([name, { kind, required, options }]) => ({
        name,
        kind,
        label: labelOf(definition, name),
        required,
        translatable: isTranslatable(definition.model, name),
        ...(options && { options }),
      })
    ),
    together: definition.together ?? [],
  }
}
