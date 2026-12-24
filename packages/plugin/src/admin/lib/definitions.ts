import { useTranslation } from "react-i18next"
import type {
  DefinitionDescription,
  DraftContent,
  FieldDescription,
  FieldValue,
} from "../../definitions"

/** Every field of a new entry or block. */
export const emptyFields = ({
  fields,
}: DefinitionDescription): Record<string, FieldValue> =>
  Object.fromEntries(
    fields.map(({ name, kind }) => [name, kind === "boolean" ? false : ""])
  )

/** The content of a new entry of the type, with every field. */
export const emptyContent = (
  definition: DefinitionDescription
): DraftContent => ({
  title: "",
  slug: "",
  sales_channel_ids: null,
  fields: emptyFields(definition),
  translations: {},
  blocks: [],
})

/** As the content API lists the definitions. */
export type DefinitionGroup = "content_types" | "block_types"

/**
 * What to call a content type or a block and its fields. The definition has the
 * English texts, also for one that a store adds; a file with another language
 * can have them under these keys.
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
  }
}
