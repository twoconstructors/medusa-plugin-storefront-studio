import { useTranslation } from "react-i18next"
import type {
  DefinitionDescription,
  DraftContent,
  FieldDescription,
} from "../../definitions"

/** The content of a new entry of the type, with every field. */
export const emptyContent = ({
  fields,
}: DefinitionDescription): DraftContent => ({
  title: "",
  slug: "",
  sales_channel_ids: null,
  fields: Object.fromEntries(
    fields.map(({ name, kind }) => [name, kind === "boolean" ? false : ""])
  ),
  translations: {},
  blocks: [],
})

/**
 * What to call a field of a content type. The definition has the English label,
 * also for a type that a store adds; a file with another language can have it
 * under this key.
 */
export const useFieldLabel = () => {
  const { t } = useTranslation()
  return (type: string, { name, label }: FieldDescription): string =>
    t(`storefrontStudio.definitions.content_types.${type}.fields.${name}`, {
      defaultValue: label,
    })
}
