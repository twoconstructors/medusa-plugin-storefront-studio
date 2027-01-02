import { useTranslation } from "react-i18next"
import type { DefinitionDescription, FieldDescription } from "../../../definitions"
import type { EditedBlock, EditedItem } from "../draft/blocks"
import {
  itemDefinition,
  labelFromName,
  useDefinitionTexts,
} from "./definitions"
import type { EditedContent } from "../draft/draft-parts"
import { isForSearch, isStoreType } from "../draft/edited-type"
import { useItemName, useShortBlockName } from "./use-block-name"
import { useTypeTexts } from "./type-texts"

type Named = {
  /** Missing for what is the entry's own. */
  block?: EditedBlock
  /**
   * In a list of the block, or of the entry itself. The definition is then that of the
   * item.
   */
  item?: EditedItem
  definition?: DefinitionDescription
  field?: FieldDescription
  /**
   * What is in no definition: `title`, `slug` or `sales_channel_ids`, or a field that is
   * gone from the definition of a block, or of a type of the store.
   */
  name?: string
}

/**
 * What to call a field away from its form, such as "Hero, Heading" or "FAQ,
 * Question (Why?), Answer". Without a field, it is the block or the item. The page
 * and its search result both have a title, so what is for search engines says so.
 */
export const useFieldName = (
  blockTypes: DefinitionDescription[],
  /** With all blocks that are named beside each other. */
  content: Pick<EditedContent, "fields" | "blocks">
) => {
  const { t } = useTranslation()
  const about = useTypeTexts()
  const ofEntry = useDefinitionTexts("content_types")
  const ofBlock = useDefinitionTexts("block_types")
  const blockName = useShortBlockName(blockTypes, content.blocks)
  const nameInBlock = useItemName("block_types")
  const nameInEntry = useItemName("content_types")
  const ownLabels: Record<string, string> = {
    title: t("storefrontStudio.editor.titleField", about),
    slug: t("storefrontStudio.editor.address.title"),
    sales_channel_ids: t("storefrontStudio.editor.channels.title"),
  }

  return ({ block, item, definition, field, name = "" }: Named) => {
    const texts = block ? ofBlock : ofEntry
    const label =
      definition && field
        ? texts.fieldLabelOf(definition.type, field)
        : (ownLabels[name] ??
          // One that the definition does not have any more.
          ((block || (definition && isStoreType(definition.type))) && name !== ""
            ? labelFromName(name)
            : undefined))
    const ownItem =
      item &&
      definition &&
      (block
        ? nameInBlock(definition, item, block)
        : nameInEntry(definition, item, content)
      ).short
    const owner =
      [block && blockName(block), ownItem].filter(Boolean).join(", ") ||
      undefined
    const isSearch = !item && !block && field && isForSearch(field.name)
    return {
      label,
      /** What to add where it is empty: to a list, an item. */
      toAdd:
        definition && field?.kind === "list"
          ? texts.labelOf(itemDefinition(definition, field))
          : label,
      /** The block or the item that it is in, or both. */
      owner,
      full: [
        owner ??
          (isSearch ? t("storefrontStudio.editor.search.title") : undefined),
        label,
      ]
        .filter(Boolean)
        .join(", "),
    }
  }
}
