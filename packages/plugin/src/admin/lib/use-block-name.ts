import type { DefinitionDescription } from "../../definitions"
import { summaryOf, type EditedBlock } from "./blocks"
import { useDefinitionTexts } from "./definitions"

/** What to call a block: by its type, and by its first text if it has any. */
export const useBlockName = (blockTypes: DefinitionDescription[]) => {
  const { labelOf } = useDefinitionTexts("block_types")
  return (block: EditedBlock) => {
    const definition = blockTypes.find(({ type }) => type === block.type)
    const label = definition ? labelOf(definition) : block.type
    const summary = summaryOf(definition, block)
    return { label, summary, name: summary ? `${label}: ${summary}` : label }
  }
}

/** The same in a list, where the type is enough unless it is there twice. */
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
