import { Input, Select, Switch, Textarea } from "@medusajs/ui"
import { Fragment, type CSSProperties, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import type {
  BlockValues,
  ContentError,
  DefinitionDescription,
  FieldDescription,
  FieldKind,
  FieldValue,
  SelectOption,
} from "../../definitions"
import {
  emptyValue,
  hasControl,
  useDefinitionTexts,
  type DefinitionGroup,
} from "../lib/definitions"
import { fieldRows } from "../lib/field-rows"
import { FormField, type ControlProps } from "./form-field"
import { ImageField } from "./image-field"
import { RichTextField } from "./rich-text-field"

/**
 * The form of a content type's, a block's or an item's own fields, built from its
 * definition, in the rows of `fieldRows`. It leaves out those of a kind that it has
 * no control for.
 */
export const DefinitionFields = ({
  group,
  definition,
  values,
  pathOf,
  errors,
  hints = {},
  rows = rowsIn(group),
  listOf,
  onChange,
}: {
  group: DefinitionGroup
  definition: DefinitionDescription
  values: BlockValues
  /** Of a field by its name, as `DraftStore` has it. */
  pathOf: (name: string) => string
  /** By path. */
  errors: Record<string, ContentError>
  /** By the field's name. */
  hints?: Record<string, string>
  /** How high a longer text is when it is empty. */
  rows?: number
  /** The form of a list, which only a block has. */
  listOf?: (field: FieldDescription) => ReactNode
  onChange: (name: string, value: FieldValue) => void
}) =>
  fieldRows({
    ...definition,
    fields: definition.fields.filter(hasControl),
  }).map((row) => {
    if (row[0].kind === "list") {
      return <Fragment key={row[0].name}>{listOf?.(row[0])}</Fragment>
    }
    const elements = row.map((field) => (
      <DefinitionField
        key={field.name}
        group={group}
        type={definition.type}
        field={field}
        rows={rows}
        // Missing when the field is newer than the draft. It is no list.
        value={(values[field.name] as FieldValue) ?? emptyValue(field)}
        path={pathOf(field.name)}
        error={errors[pathOf(field.name)]}
        hint={hints[field.name]}
        onChange={(value) => onChange(field.name, value)}
      />
    ))
    const [{ name, kind }] = row
    return row.length === 1 ? (
      elements
    ) : (
      <div key={name} className="sfs-field-pair" data-first={kind}>
        {elements}
      </div>
    )
  })

const DefinitionField = ({
  group,
  type,
  field,
  rows,
  value,
  path,
  error,
  hint,
  onChange,
}: {
  group: DefinitionGroup
  type: string
  field: FieldDescription
  rows: number
  value: FieldValue
  path: string
  error: ContentError | undefined
  hint: string | undefined
  onChange: (value: FieldValue) => void
}) => {
  const { kind, required, options } = field
  const { fieldLabelOf, optionLabelOf } = useDefinitionTexts(group)
  const label = fieldLabelOf(type, field)
  const isFilledImage = kind === "image" && value !== ""
  return (
    <FormField
      label={label}
      kind={kind}
      path={path}
      error={error}
      // An image has it beside its picture.
      hint={isFilledImage ? undefined : hint}
      isOptional={!required && kind !== "boolean"}
      isInline={kind === "boolean"}
    >
      {(control) => (
        <FieldControl
          {...control}
          kind={kind}
          label={label}
          rows={rows}
          options={options?.map((option) => ({
            value: option.value,
            label: optionLabelOf(type, field, option),
          }))}
          hint={hint}
          value={value}
          onChange={onChange}
        />
      )}
    </FormField>
  )
}

/** How high a longer text is when it is empty. */
export const rowsIn = (group: DefinitionGroup) =>
  group === "block_types" ? 2 : 3

/** What a field of the kind is changed with. */
export const FieldControl = ({
  kind,
  label,
  rows,
  options = [],
  hint,
  value,
  onChange,
  ...control
}: ControlProps & {
  kind: FieldKind
  label: string
  /** For a `textarea`. */
  rows: number
  /** For a `select`. */
  options?: readonly SelectOption[]
  /** For an `image`, what it is for. */
  hint?: string
  value: FieldValue | undefined
  onChange: (value: FieldValue) => void
}) => {
  const { t } = useTranslation()
  const text = String(value ?? "")

  switch (kind) {
    case "text":
      return (
        <Input
          {...control}
          className="sfs-input"
          autoComplete="off"
          value={text}
          onChange={(event) => onChange(event.target.value)}
        />
      )
    case "textarea":
      return (
        <Textarea
          {...control}
          className="sfs-input"
          // It grows with its text from there, because it has no handle.
          style={{ "--sfs-rows": rows } as CSSProperties}
          autoComplete="off"
          value={text}
          onChange={(event) => onChange(event.target.value)}
        />
      )
    case "link":
      return (
        <Input
          {...control}
          className="sfs-input"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          inputMode="url"
          placeholder={t("storefrontStudio.editor.link")}
          value={text}
          onChange={(event) => onChange(event.target.value)}
        />
      )
    case "rich_text":
      return (
        <RichTextField
          {...control}
          label={label}
          value={text}
          onChange={onChange}
        />
      )
    case "boolean":
      return (
        <Switch
          {...control}
          checked={value === true}
          onCheckedChange={onChange}
        />
      )
    case "select":
      return (
        <Select value={text} onValueChange={onChange}>
          <Select.Trigger {...control} className="sfs-input" aria-label={label}>
            <Select.Value />
          </Select.Trigger>
          <Select.Content className="sfs-options">
            {options.map((option) => (
              <Select.Item key={option.value} value={option.value}>
                {option.label}
              </Select.Item>
            ))}
          </Select.Content>
        </Select>
      )
    case "image":
      return (
        <ImageField
          {...control}
          label={label}
          value={text}
          hint={hint}
          onChange={onChange}
        />
      )
  }
}
