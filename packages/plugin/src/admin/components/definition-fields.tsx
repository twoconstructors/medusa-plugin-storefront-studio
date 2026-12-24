import { Input, Switch, Textarea } from "@medusajs/ui"
import type {
  ContentError,
  DefinitionDescription,
  FieldValue,
} from "../../definitions"
import { useFieldLabel } from "../lib/definitions"
import { FormField } from "./form-field"

/**
 * The form of a content type's own fields, built from its definition. A field of
 * a kind that has no control yet is left out, such as an image.
 */
export const DefinitionFields = ({
  definition,
  values,
  errors,
  onChange,
}: {
  definition: DefinitionDescription
  values: Record<string, FieldValue>
  /** By the field's name. */
  errors: Record<string, ContentError | undefined>
  onChange: (name: string, value: FieldValue) => void
}) => {
  const fieldLabel = useFieldLabel()

  return definition.fields.map((field) => {
    const { name, kind } = field
    const label = fieldLabel(definition.type, field)
    const error = errors[name]
    // Missing when the field is newer than the draft.
    const value = values[name]

    switch (kind) {
      case "text":
      case "textarea": {
        const Control = kind === "text" ? Input : Textarea
        return (
          <FormField key={name} label={label} error={error}>
            {(control) => (
              <Control
                {...control}
                autoComplete="off"
                value={String(value ?? "")}
                onChange={(event: { target: { value: string } }) =>
                  onChange(name, event.target.value)
                }
              />
            )}
          </FormField>
        )
      }
      case "boolean":
        return (
          <FormField key={name} label={label} error={error} isInline>
            {(control) => (
              <Switch
                {...control}
                checked={value === true}
                onCheckedChange={(isOn) => onChange(name, isOn)}
              />
            )}
          </FormField>
        )
      default:
        return null
    }
  })
}
