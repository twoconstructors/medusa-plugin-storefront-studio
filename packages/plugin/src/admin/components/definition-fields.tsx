import { Input, RadioGroup, Select, Switch, Textarea } from "@medusajs/ui"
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
  isDeciding,
  isInUse,
  useDefinitionTexts,
  type DefinitionGroup,
} from "../lib/texts/definitions"
import { useHasTargets } from "../lib/draft/edited-type"
import { fieldRows } from "../lib/draft/field-rows"
import { isUnshowable, misfitOf } from "../lib/draft/misfits"
import { idsIn } from "../lib/references"
import { typedNumber } from "../lib/draft/typed-number"
import { CategoriesField } from "./categories-field"
import { CollectionField } from "./collection-field"
import { DateField } from "./date-field"
import { FormField, type ControlProps } from "./form-field"
import { ImageField } from "./image-field"
import { LinkField } from "./link-field"
import { MisfitValue } from "./kept-value"
import { ProductsField } from "./products-field"
import { RichTextField } from "./rich-text-field"

/**
 * The form of a content type's, a block's or an item's own fields, built from its
 * definition, in the rows of `fieldRows`. It leaves out those that do not count
 * beside what the others have now, which keep their values. A value that does not
 * fit its field any more is shown there, to be replaced.
 */
export const DefinitionFields = ({
  group,
  definition,
  values,
  pathOf,
  errors,
  labels = {},
  hints = {},
  placeholders = {},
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
  /** By the field's name, where a heading beside it already says its own label. */
  labels?: Record<string, string>
  /** By the field's name. */
  hints?: Record<string, string>
  /** By the field's name, what stands in an empty one. */
  placeholders?: Record<string, string>
  /** How high a longer text is when it is empty. */
  rows?: number
  /** The form of a list, which an item never has. */
  listOf?: (field: FieldDescription) => ReactNode
  onChange: (name: string, value: FieldValue, isTyped: boolean) => void
}) =>
  fieldRows(definition).map((wholeRow) => {
    const isShown = (field: FieldDescription) =>
      isInUse(definition, field, values) ||
      // It stops a publish all the same.
      misfitOf(field, values[field.name]) !== undefined
    const row = wholeRow.filter(isShown)
    if (row.length === 0) {
      return null
    }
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
        isDeciding={isDeciding(definition, field)}
        isInUse={isInUse(definition, field, values)}
        // Missing when the field is newer than the draft. It is no list.
        value={(values[field.name] as FieldValue) ?? emptyValue(field)}
        path={pathOf(field.name)}
        error={errorAt(errors, pathOf(field.name), field)}
        ownLabel={labels[field.name]}
        hint={hints[field.name]}
        placeholder={placeholders[field.name]}
        onChange={(value, isTyped) => onChange(field.name, value, isTyped)}
      />
    ))
    const [{ name, kind }] = row
    // These are short, so that they have half a row also when they are alone.
    return row.length === 1 && kind !== "number" && kind !== "date" ? (
      elements
    ) : (
      <div
        key={name}
        className="sfs-field-pair"
        data-first={kind}
        data-even={row[1]?.kind === kind || undefined}
      >
        {elements}
      </div>
    )
  })

/** Of a field with several products also that of the first of them that has one. */
const errorAt = (
  errors: Record<string, ContentError>,
  path: string,
  { kind }: FieldDescription
): ContentError | undefined => {
  const ofProduct =
    kind === "products" &&
    Object.keys(errors).find((error) => error.startsWith(`${path}.`))
  return errors[path] ?? (ofProduct ? errors[ofProduct] : undefined)
}

const DefinitionField = ({
  group,
  type,
  field,
  rows,
  isDeciding,
  isInUse,
  value,
  path,
  error,
  ownLabel,
  hint,
  placeholder,
  onChange,
}: {
  group: DefinitionGroup
  type: string
  field: FieldDescription
  rows: number
  /** Whether other fields depend on it. */
  isDeciding: boolean
  /** Whether it counts beside the others. If not, it has a value to take out. */
  isInUse: boolean
  value: FieldValue
  path: string
  error: ContentError | undefined
  /** In place of the one that its definition gives. */
  ownLabel: string | undefined
  hint: string | undefined
  placeholder: string | undefined
  onChange: (value: FieldValue, isTyped: boolean) => void
}) => {
  const { t } = useTranslation()
  const { kind, required, options } = field
  const hasTargets = useHasTargets(group)
  const {
    fieldLabelOf,
    fieldDescriptionOf,
    optionLabelOf,
    optionDescriptionOf,
  } = useDefinitionTexts(group)
  const label = ownLabel ?? fieldLabelOf(type, field)
  const isBroken = isUnshowable(field, value)
  const isFilledImage = kind === "image" && value !== "" && !isBroken
  return (
    <FormField
      label={label}
      kind={kind}
      path={path}
      error={error}
      // An image has it beside its picture.
      hint={
        isFilledImage
          ? undefined
          : (hint ?? (fieldDescriptionOf(type, field) || undefined))
      }
      isOptional={!required && kind !== "boolean" && !field.publish_day}
      isInline={kind === "boolean"}
      kept={
        isBroken && (
          <MisfitValue
            label={label}
            value={value}
            path={path}
            onTakeOut={
              // A choice always has one of its options.
              kind === "select"
                ? undefined
                : () => onChange(emptyValue(field), false)
            }
          />
        )
      }
    >
      {(control) =>
        (isInUse || !isBroken) && (
          <FieldControl
            {...control}
            kind={kind}
            label={label}
            rows={rows}
            path={path}
            error={error}
            min={field.min}
            hasCards={isDeciding}
            options={options?.map((option) => ({
              value: option.value,
              label: optionLabelOf(type, field, option),
              description: optionDescriptionOf(type, field, option),
            }))}
            hint={hint}
            placeholder={
              placeholder ??
              (field.publish_day
                ? t("storefrontStudio.posts.noDate")
                : undefined)
            }
            hasTargets={hasTargets}
            value={isBroken ? undefined : value}
            onChange={onChange}
          />
        )
      }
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
  path = "",
  error,
  options = [],
  min = 0,
  hasCards = false,
  hint,
  placeholder,
  hasTargets,
  value,
  onChange,
  onPicking,
  ...control
}: ControlProps & {
  kind: FieldKind
  label: string
  /** For a `textarea`. */
  rows: number
  /** For `products`, as `DraftStore` has it. */
  path?: string
  /** For `products`, a `collection` and a `link`, which then ask for the names again. */
  error?: ContentError
  /** For a `select`. */
  options?: readonly SelectOption[]
  /** For a `number`, the smallest that it can be. */
  min?: number
  /** Whether a `select` shows its options as cards, with what each one does. */
  hasCards?: boolean
  /** For an `image`, what it is for. */
  hint?: string
  /** For a text and a day: what an empty one means, or an example. */
  placeholder?: string
  /** For a `link`, whether a page or a product can be chosen for it. */
  hasTargets?: boolean
  value: FieldValue | undefined
  /** What is typed without a long pause is one change to undo. The rest is not. */
  onChange: (value: FieldValue, isTyped: boolean) => void
  /** For a `link`: while its drawer is open, the field has to stay. */
  onPicking?: (isPicking: boolean) => void
}) => {
  const { t } = useTranslation()
  const text = String(value ?? "")
  const type = (value: FieldValue) => onChange(value, true)
  const choose = (value: FieldValue) => onChange(value, false)

  switch (kind) {
    case "text":
      return (
        <Input
          {...control}
          className="sfs-input"
          autoComplete="off"
          placeholder={placeholder}
          value={text}
          onChange={(event) => type(event.target.value)}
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
          placeholder={placeholder}
          value={text}
          onChange={(event) => type(event.target.value)}
        />
      )
    case "link":
      return (
        <LinkField
          {...control}
          label={label}
          value={text}
          error={error}
          hasTargets={hasTargets}
          onChange={onChange}
          onPicking={onPicking}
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
          onCheckedChange={choose}
        />
      )
    case "number":
      return (
        <Input
          {...control}
          className="sfs-input"
          autoComplete="off"
          // The keyboard for numbers has no minus on an iPhone.
          inputMode={min < 0 ? "text" : "numeric"}
          value={text}
          onChange={(event) => type(typedNumber(event.target.value))}
        />
      )
    case "date":
      return (
        <DateField
          {...control}
          value={text}
          placeholder={placeholder ?? t("storefrontStudio.editor.chooseDate")}
          onChange={onChange}
        />
      )
    case "products":
      return (
        <ProductsField
          {...control}
          label={label}
          path={path}
          error={error}
          value={idsIn(value)}
          onChange={choose}
        />
      )
    case "entries":
      return (
        <CategoriesField
          {...control}
          label={label}
          value={idsIn(value)}
          onChange={choose}
        />
      )
    case "collection":
      return (
        <CollectionField
          {...control}
          label={label}
          error={error}
          value={text}
          onChange={choose}
        />
      )
    case "select":
      return hasCards ? (
        <RadioGroup
          {...control}
          aria-label={label}
          value={text}
          onValueChange={choose}
        >
          {options.map((option) => (
            <RadioGroup.ChoiceBox
              key={option.value}
              className="sfs-choice"
              value={option.value}
              label={option.label}
              description={option.description ?? ""}
            />
          ))}
        </RadioGroup>
      ) : (
        <Select value={text} onValueChange={choose}>
          <Select.Trigger {...control} className="sfs-input" aria-label={label}>
            {/* Only when what was chosen is gone from the options. */}
            <Select.Value placeholder={t("storefrontStudio.editor.select")} />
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
          onChange={choose}
        />
      )
  }
}
