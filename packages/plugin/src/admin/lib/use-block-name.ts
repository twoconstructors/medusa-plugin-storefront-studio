import type { DefinitionDescription } from "../../definitions"
import {
  itemsOf,
  summaryOf,
  titleOf,
  type EditedBlock,
  type EditedItem,
} from "./blocks"
import { labelFromName, useDefinitionTexts } from "./definitions"

/** What to call a block: by its type, and by its first text if it has any. */
export const useBlockName = (blockTypes: DefinitionDescription[]) => {
  const { labelOf } = useDefinitionTexts("block_types")
  return (block: EditedBlock) => {
    const definition = blockTypes.find(({ type }) => type === block.type)
    const label = labelOf(
      definition ?? { type: block.type, label: labelFromName(block.type) }
    )
    const summary = summaryOf(definition, block)
    return { label, summary, name: summary ? `${label}: ${summary}` : label }
  }
}

/**
 * What to call an item of a list: by its first text, or without one by its place
 * in the list, which one that was removed does not have any more.
 */
export const useItemName = () => {
  const { labelOf } = useDefinitionTexts("block_types")
  return (
    /** Of the item, as `itemDefinition` gives it. */
    definition: DefinitionDescription,
    item: EditedItem,
    /** The one that it is in. */
    block: EditedBlock
  ) => {
    const label = labelOf(definition)
    const text = titleOf(definition, item)
    const position =
      Object.keys(block.fields)
        .map((list) => itemsOf(block, list).indexOf(item))
        .find((index) => index >= 0) ?? -1
    const numbered = position < 0 ? label : `${label} ${position + 1}`
    return {
      /** `""` when it has none. */
      text,
      /** Such as "Question 2". */
      numbered,
      name: text === "" ? numbered : `${label}: ${text}`,
      /** For the middle of a line. */
      short: text === "" ? numbered : `${label} (${text})`,
    }
  }
}

/** A block's name beside others, where the type is enough unless it is there twice. */
export const useShortBlockName = (
  blockTypes: DefinitionDescription[],
  blocks: EditedBlock[]
) => {
  const nameOf = useBlockName(blockTypes)
  return (block: EditedBlock): string => {
    const { label, summary } = nameOf(block)
    const isOnly = blocks.every(
      ({ key, type }) => key === block.key || type !== block.type
    )
    return isOnly || summary === "" ? label : `${label} (${summary})`
  }
}
