import type { DefinitionDescription, FieldDescription } from "../../../definitions"
import {
  itemsOf,
  localesIn,
  type EditedBlock,
  type EditedItem,
  type EditedValues,
  type ListOwner,
} from "./blocks"
import { emptyValue, itemDefinition } from "../texts/definitions"
import {
  hasSameChannels,
  originalPath,
  partOf,
  translationOf,
  translationPath,
} from "./draft-parts"
import type { DraftState } from "./draft-store"
import { isStoreType } from "./edited-type"
import { isSame } from "./is-same"
import { asOwner, isEmptyValue, type LeftoverOwner } from "./leftovers"
import { isUnshowable } from "./misfits"
import { placesOf, translatedPlaces } from "./places"
import { plainTextOf } from "./plain-rich-text"
import { idsIn, isReference } from "../references"
import { toText } from "./to-text"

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
      /** The item of a list that it is in. The definition is then that of the item. */
      item?: EditedItem
      locale?: string
      /** Of an image its id, and of a choice its value: neither is one to show. */
      text: string
      /** Only of products and of a collection, which are shown by their names. */
      ids?: string[]
    }
  /**
   * A translation that is the same, but was marked as still correct, or was kept
   * over a text that was edited in Medusa. Or neither any more, after an undo.
   */
  | {
      kind: "confirmed" | "unconfirmed" | "kept" | "unkept"
      /** Missing for the title. */
      definition?: DefinitionDescription
      field?: FieldDescription
      block?: EditedBlock
      item?: EditedItem
      locale: string
    }
  | {
      kind: "switch"
      definition: DefinitionDescription
      field: FieldDescription
      block?: EditedBlock
      item?: EditedItem
      isOn: boolean
    }
  /**
   * What the definition of a block does not allow any more, which only the screen
   * has: a field that is gone, a translation that is left over, or a value that
   * does not fit.
   */
  | {
      kind: "leftover"
      /** Missing for what is in a list of the entry itself. */
      block?: EditedBlock
      item?: EditedItem
      /** Missing for a block of a type that there is no longer. */
      definition?: DefinitionDescription
      /** Missing for one that is gone. */
      field?: FieldDescription
      name: string
      locale?: string
      /** Missing when it was taken out. */
      value?: EditedValues[string]
    }
  /** Whether the page is on in a language. */
  | { kind: "language"; locale: string; isOn: boolean }
  /** The languages that a block is shown in. */
  | { kind: "blockLanguages"; block: EditedBlock }
  | { kind: "added" | "removed"; block: EditedBlock }
  /**
   * An item of a list, with the definition of the item. Without a block, the list is
   * one of the entry itself.
   */
  | {
      kind: "added" | "removed"
      definition: DefinitionDescription
      block?: EditedBlock
      item: EditedItem
    }
  /** The order of a list. */
  | {
      kind: "itemOrder"
      definition: DefinitionDescription
      field: FieldDescription
      block?: EditedBlock
    }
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
  if (!hasSameChannels(content, stored)) {
    changes.push({ kind: "channels" })
  }
  changes.push(
    ...fieldChanges(definition, content.fields, stored.fields),
    ...listsChanges(definition, content, stored),
    // The forms of our own types do not show what is left over.
    ...(isStoreType(definition.type)
      ? leftoverChanges(
          definition,
          asOwner(content),
          asOwner(stored),
          undefined
        )
      : [])
  )

  const before = new Map(stored.blocks.map((block) => [block.key, block]))
  for (const block of content.blocks) {
    const known = before.get(block.key)
    if (!known) {
      changes.push({ kind: "added", block })
    }
    if (!isSame(block.locales, known?.locales ?? null)) {
      changes.push({ kind: "blockLanguages", block })
    }
    const blockType = blockTypes.find(({ type }) => type === block.type)
    if (blockType) {
      changes.push(
        ...fieldChanges(blockType, block.fields, known?.fields ?? {}, block),
        ...listsChanges(blockType, block, known, block)
      )
    }
    changes.push(...leftoverChanges(blockType, block, known, block))
  }
  const { gone, isMoved } = compareOrder(content.blocks, stored.blocks)
  changes.push(
    ...gone.map((block): Change => ({ kind: "removed", block })),
    ...(isMoved ? [{ kind: "order" } as const] : [])
  )
  changes.push(...translationChanges({ content, stored }, definition, blockTypes))
  return changes
}

/** Without what is in a block or an item that is added, which says all of it. */
export function withoutAddedParts(changes: Change[]): Change[] {
  const added = new Set(
    changes.flatMap((change) =>
      change.kind === "added"
        ? ["item" in change ? change.item.key : change.block.key]
        : []
    )
  )

  return changes.filter(
    (change) =>
      change.kind === "added" ||
      !(
        ("block" in change && change.block && added.has(change.block.key)) ||
        ("item" in change && change.item && added.has(change.item.key))
      )
  )
}

/** At least one, or there is no group. */
export type ChangeGroup = [Change, ...Change[]]

/**
 * The changes in groups, for one line each: all that is different in one block, or in
 * one list of the entry itself, in the original or in one language. What is in
 * neither is a group of its own.
 */
export function groupChanges(changes: Change[]): ChangeGroup[] {
  const groups = new Map<string, ChangeGroup>()
  changes.forEach((change, index) => {
    const owner =
      ("block" in change ? change.block?.key : undefined) ?? ownListOf(change)
    const locale = "locale" in change ? change.locale : undefined
    const name = owner ? `${owner} ${locale ?? ""}` : String(index)
    const group = groups.get(name)
    groups.set(name, group ? [...group, change] : [change])
  })
  return [...groups.values()]
}

/**
 * The list of the entry itself that the change is in, by the type of its items.
 * `undefined` for what is in none, and for what is in a block.
 */
export function ownListOf(change: Change): string | undefined {
  if (("block" in change && change.block) || !("definition" in change)) {
    return undefined
  }
  if ("item" in change && change.item) {
    return change.definition?.type
  }
  return "field" in change &&
    change.definition &&
    change.field?.kind === "list"
    ? itemDefinition(change.definition, change.field).type
    : undefined
}

/** Whether those that are in both have another order, and which are gone. */
function compareOrder<Thing extends { key: string }>(
  things: Thing[],
  stored: Thing[]
): { gone: Thing[]; isMoved: boolean } {
  const now = new Set(things.map(({ key }) => key))
  const before = new Set(stored.map(({ key }) => key))
  const order = things.filter(({ key }) => before.has(key))
  const oldOrder = stored.filter(({ key }) => now.has(key))
  return {
    gone: stored.filter(({ key }) => !now.has(key)),
    isMoved: order.some(({ key }, index) => key !== oldOrder[index]?.key),
  }
}

/** Of all lists of a block, or of those of the entry itself. */
const listsChanges = (
  definition: DefinitionDescription,
  owner: ListOwner,
  known: ListOwner | undefined,
  block?: EditedBlock
): Change[] =>
  definition.fields
    .filter(({ kind }) => kind === "list")
    .flatMap((field) => listChanges(definition, field, owner, known, block))

/** Of the items of a list, in the same order as those of the blocks. */
function listChanges(
  ownerType: DefinitionDescription,
  field: FieldDescription,
  owner: ListOwner,
  /** Missing for a new block, which says already that all of it is added. */
  known: ListOwner | undefined,
  /** The owner, if that is a block. */
  block: EditedBlock | undefined
): Change[] {
  const definition = itemDefinition(ownerType, field)
  const { name } = field
  const items = itemsOf(owner, name)
  const stored = itemsOf(known, name)
  const before = new Map(stored.map((item) => [item.key, item]))
  const { gone, isMoved } = compareOrder(items, stored)
  // In a tree, how deep an item is belongs to its place.
  const { depth_field } = field
  const ofForm = {
    ...definition,
    fields: definition.fields.filter(({ name }) => name !== depth_field),
  }
  const isDeeper =
    depth_field !== undefined &&
    items.some(({ key, fields }) => {
      const own = before.get(key)
      return own && !isSame(fields[depth_field], own.fields[depth_field])
    })
  const value = owner.fields[name]
  const was = known?.fields[name]
  const isBroken = isUnshowable(field, value)
  return [
    // Another kind of field had it before. New items say themselves that they are.
    ...((isBroken || (isUnshowable(field, was) && items.length === 0)) &&
    !isSame(value, was)
      ? [
          {
            kind: "leftover" as const,
            definition: ownerType,
            field,
            name,
            block,
            ...(isBroken && { value }),
          },
        ]
      : []),
    ...items.flatMap((item): Change[] => {
      const own = before.get(item.key)
      return [
        ...(known && !own
          ? [{ kind: "added" as const, definition, block, item }]
          : []),
        ...fieldChanges(ofForm, item.fields, own?.fields ?? {}, block, item),
        ...leftoverChanges(definition, item, own, block, item),
      ]
    }),
    ...gone.map(
      (item): Change => ({ kind: "removed", definition, block, item })
    ),
    ...(isMoved || isDeeper
      ? [{ kind: "itemOrder" as const, definition: ownerType, field, block }]
      : []),
  ]
}

/**
 * Of what the form has no control for, in every language: the fields that the
 * definition does not have, and the translations of those that have none now.
 */
function leftoverChanges(
  /** Missing for a type that there is no longer. All of it is left over then. */
  definition: DefinitionDescription | undefined,
  { fields, translations }: LeftoverOwner,
  /** Missing for one that is not stored. */
  known: LeftoverOwner | undefined,
  block: EditedBlock | undefined,
  item?: EditedItem
): Change[] {
  const fieldOf = (name: string) =>
    definition?.fields.find((field) => field.name === name)
  const change = (
    name: string,
    now: EditedValues[string] | undefined,
    before: EditedValues[string] | undefined,
    locale?: string
  ): Change[] => {
    const field = fieldOf(name)
    const isEmpty = isEmptyValue(now)
    return isSame(now, before) || (isEmpty && isEmptyValue(before))
      ? []
      : [
          {
            kind: "leftover",
            definition,
            field,
            name,
            block,
            item,
            locale,
            ...(!isEmpty && { value: now }),
          },
        ]
  }
  const locales = Object.keys({ ...translations, ...known?.translations })
  return [
    ...Object.keys({ ...fields, ...known?.fields })
      .filter((name) => !fieldOf(name))
      .flatMap((name) => change(name, fields[name], known?.fields[name])),
    ...locales.sort().flatMap((locale) => {
      const now = translations[locale] ?? {}
      const before = known?.translations[locale] ?? {}
      return Object.keys({ ...now, ...before })
        .filter((name) => !fieldOf(name)?.translatable)
        .flatMap((name) =>
          change(name, now[name]?.value, before[name]?.value, locale)
        )
    }),
  ]
}

/** Also in a language that the store does not have any more. */
function translationChanges(
  { content, stored }: Pick<DraftState<never>, "content" | "stored">,
  definition: DefinitionDescription,
  blockTypes: DefinitionDescription[]
): Change[] {
  const locales = new Set(
    [content, stored].flatMap(localesIn)
  )
  const places = placesOf(content, definition, blockTypes)
  return [...locales].sort().flatMap((locale) => [
    ...switchChanges({ content, stored }, locale),
    ...translatedPlaces(places, locale).flatMap(
      ({ path, definition, field, block, item }): Change[] => {
        if (originalPath(path) === "slug") {
          const text = toText(partOf(content, path))
          return text === partOf(stored, path)
            ? []
            : [{ kind: "slug", locale, text }]
        }
        const now = translationOf(content, path)
        const before = translationOf(stored, path)
        const text = now?.value ?? ""
        if (text === (before?.value ?? "")) {
          const place = { definition, field, block, item, locale }
          if (now?.replaces !== before?.replaces) {
            const isKept = now?.replaces !== undefined
            return [{ kind: isKept ? "kept" : "unkept", ...place }]
          }
          if (!now || now.original === before?.original) {
            return []
          }
          // The stored original counts too: while the server refuses the one on
          // the screen, a translation is confirmed beside that.
          const original = originalPath(path)
          const isCurrent = [content, stored].some(
            (one) => partOf(one, original) === now.original
          )
          return [{ kind: isCurrent ? "confirmed" : "unconfirmed", ...place }]
        }
        return [
          definition && field
            ? {
                kind: "field",
                definition,
                field,
                block,
                item,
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

/** A missing value is an empty one. A list has changes of its own. */
function fieldChanges(
  definition: DefinitionDescription,
  values: EditedValues,
  before: EditedValues,
  block?: EditedBlock,
  item?: EditedItem
): Change[] {
  return definition.fields.flatMap((field): Change[] => {
    const { name, kind } = field
    if (kind === "list") {
      return []
    }
    const value = values[name] ?? emptyValue(field)
    const was = before[name] ?? emptyValue(field)
    if (isSame(value, was)) {
      return []
    }
    if (
      (block || item || isStoreType(definition.type)) &&
      isUnshowable(field, value)
    ) {
      return [{ kind: "leftover", definition, field, name, block, item, value }]
    }
    if (kind === "boolean") {
      const isOn = value === true
      return [{ kind: "switch", definition, field, block, item, isOn }]
    }
    const text = toText(value)
    return [
      {
        kind: "field",
        definition,
        field,
        block,
        item,
        text: kind === "rich_text" ? plainTextOf(text) : text,
        ...((isReference(kind) || kind === "entries") && { ids: idsIn(value) }),
      },
    ]
  })
}
