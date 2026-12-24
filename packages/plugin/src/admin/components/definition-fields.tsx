import { Input, Switch, Textarea } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import type {
  ContentError,
  DefinitionDescription,
  FieldValue,
} from "../../definitions"
import { useDefinitionTexts, type DefinitionGroup } from "../lib/definitions"
import { FormField } from "./form-field"
import { RichTextField } from "./rich-text-field"

/**
 * The form of a content type's or a block's own fields, built from its
 * definition. A field of a kind that has no control yet is left out, such as an
 * image.
 */
export const DefinitionFields = ({
  group,
  definition,
  values,
  pathOf,
  errors,
  onChange,
}: {
  group: DefinitionGroup
  definition: DefinitionDescription
  values: Record<string, FieldValue>
  /** Of a field by its name, as `DraftStore` has it. */
  pathOf: (name: string) => string
  /** By path. */
  errors: Record<string, ContentError>
  onChange: (name: string, value: FieldValue) => void
}) => {
  const { t } = useTranslation()
  const { fieldLabelOf } = useDefinitionTexts(group)

  return definition.fields.map((field) => {
    const { name, kind } = field
    const label = fieldLabelOf(definition.type, field)
    const path = pathOf(name)
    const props = { label, path, error: errors[path] }
    // Missing when the field is newer than the draft.
    const value = values[name]

    switch (kind) {
      case "text":
      case "textarea": {
        const Control = kind === "text" ? Input : Textarea
        return (
          <FormField key={name} {...props}>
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
      case "link":
        return (
          <FormField key={name} {...props}>
            {(control) => (
              <Input
                {...control}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                inputMode="url"
                placeholder={t("storefrontStudio.editor.link")}
                value={String(value ?? "")}
                onChange={(event) => onChange(name, event.target.value)}
              />
            )}
          </FormField>
        )
      case "rich_text":
        return (
          <FormField key={name} {...props}>
            {(control) => (
              <RichTextField
                {...control}
                label={label}
                value={String(value ?? "")}
                onChange={(text) => onChange(name, text)}
              />
            )}
          </FormField>
        )
      case "boolean":
        return (
          <FormField key={name} {...props} isInline>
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
