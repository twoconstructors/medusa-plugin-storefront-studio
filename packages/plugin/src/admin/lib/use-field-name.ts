import { useTranslation } from "react-i18next"
import type { DefinitionDescription, FieldDescription } from "../../definitions"
import type { EditedBlock } from "./blocks"
import { useDefinitionTexts } from "./definitions"
import { useShortBlockName } from "./use-block-name"

type Named = {
  /** Missing for what is the entry's own. */
  block?: EditedBlock
  definition?: DefinitionDescription
  field?: FieldDescription
  /** `title`, `slug` or `sales_channel_ids`, which are in no definition. */
  name?: string
}

/**
 * What to call a field away from its form, such as "Hero, Heading". The page and
 * its search result both have a title, so those of the type name their part of
 * the settings.
 */
export const useFieldName = (
  blockTypes: DefinitionDescription[],
  /** All blocks that are named beside each other. */
  blocks: EditedBlock[]
) => {
  const { t } = useTranslation()
  const ofEntry = useDefinitionTexts("content_types")
  const ofBlock = useDefinitionTexts("block_types")
  const blockName = useShortBlockName(blockTypes, blocks)
  const ownLabels: Record<string, string> = {
    title: t("storefrontStudio.editor.titleField"),
    slug: t("storefrontStudio.editor.address.title"),
    sales_channel_ids: t("storefrontStudio.editor.channels.title"),
  }

  return ({ block, definition, field, name = "" }: Named) => {
    const label =
      definition && field
        ? (block ? ofBlock : ofEntry).fieldLabelOf(definition.type, field)
        : ownLabels[name]
    const owner = block
      ? blockName(block)
      : field && t("storefrontStudio.editor.search.title")
    return {
      label,
      block: block && owner,
      full: [owner, label].filter(Boolean).join(", "),
    }
  }
}
