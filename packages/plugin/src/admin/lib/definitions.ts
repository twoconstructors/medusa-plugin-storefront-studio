import { useTranslation } from "react-i18next"
import type {
  BlockValues,
  DefinitionDescription,
  DraftContent,
  FieldDescription,
  FieldValue,
  SelectOption,
} from "../../definitions"

/**
 * Of a field that nobody has filled in, but not of a list. A choice has its first
 * option.
 */
export const emptyValue = ({ kind, options }: FieldDescription): FieldValue =>
  kind === "boolean" ? false : (options?.[0]?.value ?? "")

/** Every field of a new block. */
export const emptyFields = ({ fields }: DefinitionDescription): BlockValues =>
  Object.fromEntries(
    fields.map((field) => [
      field.name,
      field.kind === "list" ? [] : emptyValue(field),
    ])
  )

/**
 * The definition of the items of a list, for all that is made for a block's. Its
 * type is the path of their texts, below that of the block.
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

/** The content of a new entry of the type, with every field. */
export const emptyContent = ({
  fields,
}: DefinitionDescription): DraftContent => ({
  title: "",
  slug: "",
  sales_channel_ids: null,
  fields: Object.fromEntries(
    fields.map((field) => [field.name, emptyValue(field)])
  ),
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
    labelOf: ({ type, label }: DefinitionDescription) =>
      text(`${type}.label`, label),
    descriptionOf: ({ type, description }: DefinitionDescription) =>
      text(`${type}.description`, description ?? ""),
    fieldLabelOf: (type: string, { name, label }: FieldDescription) =>
      text(`${type}.fields.${name}`, label),
    /** Not below the field's own key, which is a text. */
    optionLabelOf: (
      type: string,
      { name }: FieldDescription,
      { value, label }: SelectOption
    ) => text(`${type}.options.${name}.${value}`, label),
  }
}
