import { Hint, Input, Switch, Text, Textarea } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import type {
  ContentError,
  DefinitionDescription,
  FieldValue,
} from "../../definitions"
import { useDefinitionTexts, type DefinitionGroup } from "../lib/definitions"
import { FormField } from "./form-field"

/**
 * The form of a content type's or a block's own fields, built from its
 * definition. A field of a kind that has no control yet is left out, such as an
 * image.
 */
export const DefinitionFields = ({
  group,
  definition,
  values,
  errors,
  onChange,
}: {
  group: DefinitionGroup
  definition: DefinitionDescription
  values: Record<string, FieldValue>
  /** By the field's name. */
  errors: Record<string, ContentError | undefined>
  onChange: (name: string, value: FieldValue) => void
}) => {
  const { t } = useTranslation()
  const { fieldLabelOf } = useDefinitionTexts(group)

  return definition.fields.map((field) => {
    const { name, kind } = field
    const label = fieldLabelOf(definition.type, field)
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
      case "link":
        return (
          <FormField key={name} label={label} error={error}>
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
          <div key={name} className="flex flex-col gap-y-1">
            <Text size="small" leading="compact" weight="plus">
              {label}
            </Text>
            <Hint>{t("storefrontStudio.editor.richText")}</Hint>
          </div>
        )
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
