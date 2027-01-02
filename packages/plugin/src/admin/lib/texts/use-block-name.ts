import type { DefinitionDescription } from "../../../definitions"
import {
  hasTitle,
  itemsOf,
  summaryOf,
  titleOf,
  type EditedBlock,
  type EditedItem,
  type ListOwner,
} from "../draft/blocks"
import {
  labelFromName,
  useDefinitionTexts,
  type DefinitionGroup,
} from "./definitions"
import { useKnownLinkName } from "../api/link-targets"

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
 * What to call an item of a list: by its first text, by what an item of a menu leads to, or by its first choice when it
 * has no field for a text. Without either, it is its place in the list, which one that
 * was removed does not have any more.
 */
export const useItemName = (
  /** Of what the item is in: a block, or the entry itself. */
  group: DefinitionGroup
) => {
  const { labelOf, optionLabelOf } = useDefinitionTexts(group)
  const linkName = useKnownLinkName()
  /** Of what an item of a menu leads to, when it has no label. */
  const targetNameOf = (
    { fields }: DefinitionDescription,
    item: EditedItem
  ): string => {
    const link = fields.find(({ name_of }) => name_of !== undefined)?.name_of
    const value = link === undefined ? undefined : item.fields[link]
    return typeof value === "string" ? linkName(value) : ""
  }
  /** Such as "Instagram", for a link that has no text of its own. */
  const choiceOf = (
    { type, fields }: DefinitionDescription,
    item: EditedItem
  ): string => {
    const field = fields.find(({ kind }) => kind === "select")
    const option = field?.options?.find(
      ({ value }) => value === item.fields[field.name]
    )
    return field && option ? optionLabelOf(type, field, option) : ""
  }
  return (
    /** Of the item, as `itemDefinition` gives it. */
    definition: DefinitionDescription,
    item: EditedItem,
    /** The one that it is in. */
    owner: ListOwner
  ) => {
    const label = labelOf(definition)
    const text = hasTitle(definition)
      ? titleOf(definition, item) || targetNameOf(definition, item)
      : choiceOf(definition, item)
    const position =
      Object.keys(owner.fields)
        .map((list) => itemsOf(owner, list).indexOf(item))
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
