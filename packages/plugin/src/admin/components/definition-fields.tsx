import { Input, Switch, Textarea } from "@medusajs/ui"
import type { CSSProperties } from "react"
import { useTranslation } from "react-i18next"
import type {
  ContentError,
  DefinitionDescription,
  FieldDescription,
  FieldValue,
} from "../../definitions"
import { useDefinitionTexts, type DefinitionGroup } from "../lib/definitions"
import { FormField } from "./form-field"
import { RichTextField } from "./rich-text-field"

/**
 * The form of a content type's or a block's own fields, built from its
 * definition. A field of a kind that has no control yet is left out, such as an
 * image. Two that belong together, such as a button's label and its link, are
 * side by side.
 */
export const DefinitionFields = ({
  group,
  definition,
  values,
  pathOf,
  errors,
  hints = {},
  onChange,
}: {
  group: DefinitionGroup
  definition: DefinitionDescription
  values: Record<string, FieldValue>
  /** Of a field by its name, as `DraftStore` has it. */
  pathOf: (name: string) => string
  /** By path. */
  errors: Record<string, ContentError>
  /** By the field's name. */
  hints?: Record<string, string>
  onChange: (name: string, value: FieldValue) => void
}) => {
  const { fields, together } = definition

  const elementOf = (field: FieldDescription) => (
    <DefinitionField
      key={field.name}
      group={group}
      type={definition.type}
      field={field}
      // Missing when the field is newer than the draft.
      value={values[field.name]}
      path={pathOf(field.name)}
      error={errors[pathOf(field.name)]}
      hint={hints[field.name]}
      onChange={(value) => onChange(field.name, value)}
    />
  )
  /** The field after it, when the two are a pair. */
  const partnerOf = (index: number) => {
    const [field, next] = fields.slice(index, index + 2)
    return together.some(
      (names) =>
        names.length === 2 && names[0] === field?.name && names[1] === next?.name
    )
      ? next
      : undefined
  }

  return fields.map((field, index) => {
    if (index > 0 && partnerOf(index - 1)) {
      return null
    }
    const partner = partnerOf(index)
    return partner ? (
      <div key={field.name} className="sfs-field-pair">
        {elementOf(field)}
        {elementOf(partner)}
      </div>
    ) : (
      elementOf(field)
    )
  })
}

const DefinitionField = ({
  group,
  type,
  field,
  value,
  path,
  error,
  hint,
  onChange,
}: {
  group: DefinitionGroup
  type: string
  field: FieldDescription
  value: FieldValue | undefined
  path: string
  error: ContentError | undefined
  hint: string | undefined
  onChange: (value: FieldValue) => void
}) => {
  const { t } = useTranslation()
  const { kind } = field
  const label = useDefinitionTexts(group).fieldLabelOf(type, field)
  const props = { label, kind, path, error, hint, isOptional: !field.required }

  switch (kind) {
    case "text":
      return (
        <FormField {...props}>
          {(control) => (
            <Input
              {...control}
              className="sfs-input"
              autoComplete="off"
              value={String(value ?? "")}
              onChange={(event) => onChange(event.target.value)}
            />
          )}
        </FormField>
      )
    case "textarea":
      return (
        <FormField {...props}>
          {(control) => (
            <Textarea
              {...control}
              className="sfs-input"
              // It grows with its text from there, because it has no handle.
              style={
                {
                  "--sfs-rows": group === "block_types" ? 2 : 3,
                } as CSSProperties
              }
              autoComplete="off"
              value={String(value ?? "")}
              onChange={(event) => onChange(event.target.value)}
            />
          )}
        </FormField>
      )
    case "link":
      return (
        <FormField {...props}>
          {(control) => (
            <Input
              {...control}
              className="sfs-input"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              inputMode="url"
              placeholder={t("storefrontStudio.editor.link")}
              value={String(value ?? "")}
              onChange={(event) => onChange(event.target.value)}
            />
          )}
        </FormField>
      )
    case "rich_text":
      return (
        <FormField {...props}>
          {(control) => (
            <RichTextField
              {...control}
              label={label}
              value={String(value ?? "")}
              onChange={onChange}
            />
          )}
        </FormField>
      )
    case "boolean":
      return (
        <FormField {...props} isOptional={false} isInline>
          {(control) => (
            <Switch
              {...control}
              checked={value === true}
              onCheckedChange={onChange}
            />
          )}
        </FormField>
      )
    default:
      return null
  }
}
