import { useTranslation } from "react-i18next"
import type { DefinitionDescription, FieldDescription } from "../../definitions"
import type { EditedBlock, EditedItem } from "./blocks"
import {
  itemDefinition,
  labelFromName,
  useDefinitionTexts,
} from "./definitions"
import { describesProduct } from "./edited-type"
import { useItemName, useShortBlockName } from "./use-block-name"

type Named = {
  /** Missing for what is the entry's own. */
  block?: EditedBlock
  /** In a list of the block. The definition is then that of the item. */
  item?: EditedItem
  definition?: DefinitionDescription
  field?: FieldDescription
  /**
   * What is in no definition: `title`, `slug` or `sales_channel_ids`, or a field of
   * a block that is gone from its own.
   */
  name?: string
}

/**
 * What to call a field away from its form, such as "Hero, Heading" or "FAQ,
 * Question (Why?), Answer". Without a field, it is the block or the item. The page
 * and its search result both have a title, so those of the type name their part of
 * the settings. A product's description has only its own.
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
  const itemName = useItemName()
  const ownLabels: Record<string, string> = {
    title: t("storefrontStudio.editor.titleField"),
    slug: t("storefrontStudio.editor.address.title"),
    sales_channel_ids: t("storefrontStudio.editor.channels.title"),
  }

  return ({ block, item, definition, field, name = "" }: Named) => {
    const label =
      definition && field
        ? (block ? ofBlock : ofEntry).fieldLabelOf(definition.type, field)
        : (ownLabels[name] ??
          // In a block, one that its definition does not have any more.
          (block && name !== "" ? labelFromName(name) : undefined))
    const ownItem =
      block && item && definition && itemName(definition, item, block).short
    const inBlock =
      block && [blockName(block), ownItem].filter(Boolean).join(", ")
    const isSearch = field && !(definition && describesProduct(definition))
    const owner =
      inBlock ??
      (isSearch ? t("storefrontStudio.editor.search.title") : undefined)
    return {
      label,
      /** What to add where it is empty: to a list, an item. */
      toAdd:
        definition && field?.kind === "list"
          ? ofBlock.labelOf(itemDefinition(definition, field))
          : label,
      block: inBlock,
      full: [owner, label].filter(Boolean).join(", "),
    }
  }
}
