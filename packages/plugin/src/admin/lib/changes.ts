import type { DefinitionDescription, FieldDescription } from "../../definitions"
import type { EditedBlock } from "./blocks"
import { emptyValue } from "./definitions"
import {
  originalPath,
  partOf,
  translationOf,
  translationPath,
} from "./draft-parts"
import type { DraftState } from "./draft-store"
import { placesOf, translatedPlaces } from "./places"
import { plainTextOf } from "./plain-rich-text"

/** What differs between the screen and what the changes are based on. */
export type Change =
  | {
      kind: "title" | "slug"
      /** Missing for the original. */
      locale?: string
      /** As it can be copied. `""` when it was emptied. */
      text: string
    }
  | {
      kind: "field"
      definition: DefinitionDescription
      field: FieldDescription
      /** Missing for a field of the entry itself. */
      block?: EditedBlock
      locale?: string
      /** Of an image its id, and of a choice its value: neither is one to show. */
      text: string
    }
  /**
   * A translation that is the same, but was marked as still correct, or was kept
   * over a text that was edited in Medusa.
   */
  | {
      kind: "confirmed" | "kept"
      /** Missing for the title. */
      definition?: DefinitionDescription
      field?: FieldDescription
      block?: EditedBlock
      locale: string
    }
  | {
      kind: "switch"
      definition: DefinitionDescription
      field: FieldDescription
      block?: EditedBlock
      isOn: boolean
    }
  /** Whether the page is on in a language. */
  | { kind: "language"; locale: string; isOn: boolean }
  | { kind: "added" | "removed"; block: EditedBlock }
  | { kind: "channels" | "order" }

/**
 * The changes that are not saved: first those of the original from top to bottom,
 * and then those of each language.
 */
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
  changes.push(...translationChanges({ content, stored }, definition, blockTypes))
  return changes
}

/** Also in a language that the store does not have any more. */
function translationChanges(
  { content, stored }: Pick<DraftState<never>, "content" | "stored">,
  definition: DefinitionDescription,
  blockTypes: DefinitionDescription[]
): Change[] {
  const locales = new Set(
    [content, stored].flatMap(({ translations, blocks }) =>
      [translations, ...blocks.map((block) => block.translations)].flatMap(
        Object.keys
      )
    )
  )
  const places = placesOf(content, definition, blockTypes)
  return [...locales].sort().flatMap((locale) => [
    ...switchChanges({ content, stored }, locale),
    ...translatedPlaces(places, locale).flatMap(
      ({ path, definition, field, block }): Change[] => {
        if (originalPath(path) === "slug") {
          const text = String(partOf(content, path))
          return text === partOf(stored, path)
            ? []
            : [{ kind: "slug", locale, text }]
        }
        const now = translationOf(content, path)
        const before = translationOf(stored, path)
        const text = now?.value ?? ""
        if (text === (before?.value ?? "")) {
          if (now?.replaces !== undefined && now.replaces !== before?.replaces) {
            return [{ kind: "kept", definition, field, block, locale }]
          }
          return now && now.original !== before?.original
            ? [{ kind: "confirmed", definition, field, block, locale }]
            : []
        }
        return [
          definition && field
            ? {
                kind: "field",
                definition,
                field,
                block,
                locale,
                text: field.kind === "rich_text" ? plainTextOf(text) : text,
              }
            : { kind: "title", locale, text },
        ]
      }
    ),
  ])
}

function switchChanges(
  { content, stored }: Pick<DraftState<never>, "content" | "stored">,
  locale: string
): Change[] {
  const path = translationPath("is_enabled", locale)
  const isOn = partOf(content, path) === true
  return isOn === partOf(stored, path)
    ? []
    : [{ kind: "language", locale, isOn }]
}

/** A missing value is an empty one. */
function fieldChanges(
  definition: DefinitionDescription,
  values: EditedBlock["fields"],
  before: EditedBlock["fields"],
  block?: EditedBlock
): Change[] {
  return definition.fields.flatMap((field): Change[] => {
    const { name, kind } = field
    if (kind === "list") {
      // It is not in the form, so it only changes with its block.
      return []
    }
    if (kind === "boolean") {
      const isOn = values[name] === true
      return isOn === (before[name] === true)
        ? []
        : [{ kind: "switch", definition, field, block, isOn }]
    }
    const text = String(values[name] ?? emptyValue(field))
    if (text === String(before[name] ?? emptyValue(field))) {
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
