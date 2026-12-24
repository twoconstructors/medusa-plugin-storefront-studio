import type { DefinitionDescription, FieldDescription } from "../../definitions"
import type { EditedBlock } from "./blocks"
import type { DraftState } from "./draft-store"
import { plainTextOf } from "./plain-rich-text"

/** What differs between the screen and what the changes are based on. */
export type Change =
  | {
      kind: "title" | "slug"
      /** As it can be copied. `""` when it was emptied. */
      text: string
    }
  | {
      kind: "field"
      definition: DefinitionDescription
      field: FieldDescription
      /** Missing for a field of the entry itself. */
      block?: EditedBlock
      text: string
    }
  | {
      kind: "switch"
      definition: DefinitionDescription
      field: FieldDescription
      block?: EditedBlock
      isOn: boolean
    }
  | { kind: "added" | "removed"; block: EditedBlock }
  | { kind: "channels" | "order" }

/** The changes that are not saved, from top to bottom. */
export function changesOf(
  { content, stored }: Pick<DraftState<never>, "content" | "stored">,
  definition: DefinitionDescription,
  blockTypes: DefinitionDescription[]
): Change[] {
  const changes: Change[] = []
  for (const kind of ["title", "slug"] as const) {
    if (content[kind] !== stored[kind]) {
      changes.push({ kind, text: content[kind] })
    }
  }
  const { sales_channel_ids: ids } = content
  if (JSON.stringify(ids) !== JSON.stringify(stored.sales_channel_ids)) {
    changes.push({ kind: "channels" })
  }
  changes.push(...fieldChanges(definition, content.fields, stored.fields))

  const before = new Map(stored.blocks.map((block) => [block.key, block]))
  const now = new Set(content.blocks.map(({ key }) => key))
  for (const block of content.blocks) {
    const known = before.get(block.key)
    if (!known) {
      changes.push({ kind: "added", block })
    }
    const blockType = blockTypes.find(({ type }) => type === block.type)
    if (blockType) {
      changes.push(
        ...fieldChanges(blockType, block.fields, known?.fields ?? {}, block)
      )
    }
  }
  for (const block of stored.blocks) {
    if (!now.has(block.key)) {
      changes.push({ kind: "removed", block })
    }
  }
  const order = content.blocks.filter(({ key }) => before.has(key))
  const oldOrder = stored.blocks.filter(({ key }) => now.has(key))
  if (order.some(({ key }, index) => key !== oldOrder[index].key)) {
    changes.push({ kind: "order" })
  }
  return changes
}

/** Of the fields that the editor shows. A missing value is an empty one. */
function fieldChanges(
  definition: DefinitionDescription,
  values: EditedBlock["fields"],
  before: EditedBlock["fields"],
  block?: EditedBlock
): Change[] {
  return definition.fields.flatMap((field): Change[] => {
    const { name, kind } = field
    if (kind === "boolean") {
      const isOn = values[name] === true
      return isOn === (before[name] === true)
        ? []
        : [{ kind: "switch", definition, field, block, isOn }]
    }
    const text = String(values[name] ?? "")
    if (kind === "image" || text === String(before[name] ?? "")) {
      return []
    }
    return [
      {
        kind: "field",
        definition,
        field,
        block,
        text: kind === "rich_text" ? plainTextOf(text) : text,
      },
    ]
  })
}
