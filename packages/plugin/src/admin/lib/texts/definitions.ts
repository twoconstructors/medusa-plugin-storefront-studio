import { useTranslation } from "react-i18next"
import type {
  BlockValues,
  DefinitionDescription,
  DraftContent,
  FieldDescription,
  FieldValue,
  SelectOption,
} from "../../../definitions"
import { labelOf } from "../../../definitions/define"
import { mapItems } from "../../../definitions/items"
import { misfitOf } from "../draft/misfits"

/**
 * Of a field that nobody has filled in, but not of a list. A choice has its first
 * option, and a number the one that its definition gives.
 */
export function emptyValue(field: FieldDescription): FieldValue {
  switch (field.kind) {
    case "boolean":
      return false
    case "number":
      return field.default ?? 0
    case "products":
    case "entries":
      return []
    default:
      return field.options?.[0]?.value ?? ""
  }
}

/** Whether it says which others are in the form, so that it has room for more. */
export const isDeciding = (
  { fields }: Pick<DefinitionDescription, "fields">,
  { name }: FieldDescription
): boolean => fields.some(({ only_when }) => only_when?.field === name)

/** Whether a field counts beside the values that the others have. */
export function isInUse(
  { fields }: Pick<DefinitionDescription, "fields">,
  { only_when: condition }: FieldDescription,
  values: Record<string, unknown>
): boolean {
  const other = fields.find(({ name }) => name === condition?.field)
  if (!condition || !other) {
    return true
  }
  const value = values[other.name] ?? emptyValue(other)
  // As on the server, one that does not fit counts as an empty one.
  return (misfitOf(other, value) ? emptyValue(other) : value) === condition.value
}

/** What to call a field or a block that no definition names any more. */
export const labelFromName = (name: string): string =>
  labelOf({ fields: { [name]: {} } }, name)

/** Every field of a new block. */
export const emptyFields = ({ fields }: DefinitionDescription): BlockValues =>
  Object.fromEntries(
    fields.map((field) => [
      field.name,
      field.kind === "list" ? [] : emptyValue(field),
    ])
  )

/**
 * Content with an empty value in every field that it lacks, as the server stores it.
 * It can be from before its definitions had these.
 */
export function withEveryField(
  content: DraftContent,
  type: DefinitionDescription,
  blockTypes: DefinitionDescription[]
): DraftContent {
  return {
    ...withFieldsOf(content, type),
    blocks: content.blocks.map((block) => {
      const definition = blockTypes.find(({ type }) => type === block.type)
      return definition ? withFieldsOf(block, definition) : block
    }),
  }
}

/** A block or the entry itself with every field, also in the items of its lists. */
const withFieldsOf = <Owner extends { fields: BlockValues }>(
  owner: Owner,
  definition: DefinitionDescription
): Owner =>
  mapItems(
    { ...owner, fields: filledIn(definition, owner.fields) },
    (item, list) => {
      const field = definition.fields.find(({ name }) => name === list)
      return field?.kind === "list"
        ? {
            ...item,
            fields: filledIn(itemDefinition(definition, field), item.fields),
          }
        : item
    }
  )

const filledIn = <Values extends BlockValues>(
  definition: DefinitionDescription,
  values: Values
): Values => ({
  ...values,
  ...Object.fromEntries(
    Object.entries(emptyFields(definition)).map(([name, empty]) => [
      name,
      values[name] ?? empty,
    ])
  ),
})

/**
 * The definition of the items of a list, for all that is made for a block's. Its
 * type is the path of their texts, below that of the block or the content type.
 */
export const itemDefinition = (
  { type }: DefinitionDescription,
  { name, label, item_label = label, fields = [] }: FieldDescription
): DefinitionDescription => ({
  type: `${type}.items.${name}`,
  label: item_label,
  description: null,
  fields,
  together: [],
})

/**
 * The list that has the items of a definition of `itemDefinition`, and the block or
 * the content type that it is in.
 */
export const listOfItems = (
  definitions: DefinitionDescription[],
  { type }: Pick<DefinitionDescription, "type">
): { definition: DefinitionDescription; field: FieldDescription } | undefined =>
  definitions
    .flatMap((definition) =>
      definition.fields.map((field) => ({ definition, field }))
    )
    .find(
      ({ definition, field }) =>
        field.kind === "list" &&
        itemDefinition(definition, field).type === type
    )

/** The content of a new entry of the type, with every field. */
export const emptyContent = (type: DefinitionDescription): DraftContent => ({
  title: "",
  slug: "",
  sales_channel_ids: null,
  fields: emptyFields(type),
  translations: {},
  blocks: [],
})

/** As the content API lists the definitions. */
export type DefinitionGroup = "content_types" | "block_types"

/**
 * What to call a content type or a block, its fields and what they offer to
 * choose from. The definition has the English texts, also for one that a store
 * adds; a file with another language can have them under these keys.
 */
export const useDefinitionTexts = (group: DefinitionGroup) => {
  const { t } = useTranslation()
  const text = (path: string, defaultValue: string): string =>
    t(`storefrontStudio.definitions.${group}.${path}`, { defaultValue })

  return {
    labelOf: ({ type, label }: Pick<DefinitionDescription, "type" | "label">) =>
      text(`${type}.label`, label),
    /** What to call several entries of a content type that the store adds. */
    pluralOf: ({
      type,
      label,
      plural,
    }: Pick<DefinitionDescription, "type" | "label" | "plural">) =>
      text(`${type}.plural`, plural ?? label),
    descriptionOf: ({ type, description }: DefinitionDescription) =>
      text(`${type}.description`, description ?? ""),
    fieldLabelOf: (type: string, { name, label }: FieldDescription) =>
      text(`${type}.fields.${name}`, label),
    /** What the field is for, or `""`. */
    fieldDescriptionOf: (
      type: string,
      { name, description }: FieldDescription
    ) => text(`${type}.fieldDescriptions.${name}`, description ?? ""),
    optionDescriptionOf: (
      type: string,
      { name }: FieldDescription,
      { value, description }: SelectOption
    ) =>
      text(`${type}.optionDescriptions.${name}.${value}`, description ?? ""),
    /** Not below the field's own key, which is a text. */
    optionLabelOf: (
      type: string,
      { name }: FieldDescription,
      { value, label }: SelectOption
    ) => text(`${type}.options.${name}.${value}`, label),
  }
}
