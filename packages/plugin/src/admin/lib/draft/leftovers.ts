import type {
  ContentError,
  DefinitionDescription,
  FieldDescription,
} from "../../../definitions"
import {
  itemsOf,
  type EditedBlock,
  type EditedItem,
  type EditedValues,
} from "./blocks"
import { itemDefinition } from "../texts/definitions"
import {
  blockFieldPath,
  itemFieldPath,
  leftoverPath,
  ownFieldPath,
  partOf,
  translationPath,
  type DraftParts,
  type EditedContent,
} from "./draft-parts"
import { isStoreType } from "./edited-type"
import { isSame } from "./is-same"
import { misfitOf } from "./misfits"
import { placesOf, shownPath, translatedPlaces, type Place } from "./places"

/**
 * What a block, an item or the entry itself has in a field, and its form has no control for: all of
 * a field that is gone, the translations of one that is the same in every language
 * now, and those that do not fit in a language that cannot be chosen. The original's
 * form shows it, to copy it and to take it out.
 */
export type Leftover = {
  name: string
  /** Missing for one that is gone. */
  field?: FieldDescription
  /** The original, only of a field that is gone. */
  value?: EditedValues[string]
  texts: { locale: string; text: string }[]
}

/** What has fields: a block, an item, or the entry as `asOwner` gives it. */
export type LeftoverOwner = Pick<
  EditedBlock | EditedItem,
  "fields" | "translations"
>

export function leftoversOf(
  { fields, translations }: LeftoverOwner,
  definition: DefinitionDescription,
  /** The codes of the languages that can be chosen. */
  locales: string[]
): Leftover[] {
  const names = [
    ...new Set([fields, ...Object.values(translations)].flatMap(Object.keys)),
  ]
  return names.flatMap((name): Leftover[] => {
    const field = definition.fields.find((field) => field.name === name)
    const texts = Object.entries(translations).flatMap(([locale, own]) => {
      const text = own[name]?.value
      const isLeft =
        text !== undefined &&
        (!field?.translatable ||
          (!locales.includes(locale) && misfitOf(field, text) !== undefined))
      return isLeft ? [{ locale, text }] : []
    })
    const value = field ? undefined : fields[name]
    // A field that is gone and was empty has nothing to copy, and stops nothing.
    const isLeft = field
      ? texts.length > 0
      : !isEmptyValue(value) || texts.some(({ text }) => text.trim() !== "")
    return isLeft ? [{ name, ...(field ? { field } : { value }), texts }] : []
  })
}

/** A switch that is off is not empty: it can have been on in every other block. */
export const isEmptyValue = (
  value: EditedValues[string] | undefined
): boolean =>
  value === undefined ||
  value === null ||
  (typeof value === "string" && value.trim() === "") ||
  (Array.isArray(value) && value.length === 0)

/** What takes it out. `original` is the path that the field has, or had. */
export const withoutLeftover = (
  { field, texts }: Leftover,
  original: string
): DraftParts => ({
  ...(!field && { [original]: null }),
  ...Object.fromEntries(
    texts.map(({ locale }) => [translationPath(original, locale), null])
  ),
})

/** The entry's own fields, with the translations of each language as a block has them. */
export const asOwner = ({
  fields,
  translations,
}: Pick<EditedContent, "fields" | "translations">): LeftoverOwner => ({
  fields,
  translations: Object.fromEntries(
    Object.entries(translations).map(([locale, { fields }]) => [locale, fields])
  ),
})

type OwnerAt = {
  owner: LeftoverOwner
  definition: DefinitionDescription
  block?: EditedBlock
  item?: EditedItem
  pathOf: (name: string) => string
}

/** One with the items in its lists, each with its definition and its fields' paths. */
const withItsItems = (at: OwnerAt): OwnerAt[] => [
  at,
  ...at.definition.fields
    .filter(({ kind }) => kind === "list")
    .flatMap((field) =>
      itemsOf(at.owner, field.name).map((item) => ({
        ...at,
        owner: item,
        definition: itemDefinition(at.definition, field),
        item,
        pathOf: (name: string) =>
          itemFieldPath(at.pathOf(field.name), item.key, name),
      }))
    ),
]

/** The entry itself and its blocks, each followed by its items. */
export const ownersIn = (
  content: Pick<EditedContent, "fields" | "translations" | "blocks">,
  definition: DefinitionDescription,
  blockTypes: DefinitionDescription[]
): OwnerAt[] => [
  ...withItsItems({
    owner: asOwner(content),
    definition,
    pathOf: ownFieldPath,
  }),
  ...content.blocks.flatMap((block) => {
    const definition = blockTypes.find(({ type }) => type === block.type)
    return definition
      ? withItsItems({
          owner: block,
          definition,
          block,
          pathOf: (name) => blockFieldPath(block.key, name),
        })
      : []
  }),
]

/**
 * The places of the translations that are left over and stop a publish. They are
 * in the original's form, so they have no `locale`.
 */
export const leftoverPlaces = (
  content: Pick<EditedContent, "fields" | "translations" | "blocks">,
  definition: DefinitionDescription,
  blockTypes: DefinitionDescription[],
  locales: string[]
): Place[] =>
  ownersIn(content, definition, blockTypes)
    // The forms of our own types have no place for these.
    .filter(({ block }) => block || isStoreType(definition.type))
    .flatMap(({ owner, definition, block, item, pathOf }) =>
      leftoversOf(owner, definition, locales).flatMap(
        ({ name, field, texts }) =>
          field
            ? texts.map(({ locale }) => ({
                path: translationPath(pathOf(name), locale),
                shownAt: leftoverPath(pathOf(name)),
                field,
                definition,
                ...(block && { block }),
                ...(item && { item }),
              }))
            : []
      )
    )

type Misfit = { place: Place; error: ContentError }

/**
 * What the stored draft has although its definition does not allow it any more, so
 * that a publish would refuse it. A save keeps it, and only warns.
 */
export function misfitsIn(
  stored: EditedContent,
  definition: DefinitionDescription,
  blockTypes: DefinitionDescription[],
  locales: string[]
): Misfit[] {
  const places = placesOf(stored, definition, blockTypes)
  return [
    ...places,
    ...leftoverPlaces(stored, definition, blockTypes, locales),
    ...locales.flatMap((locale) => translatedPlaces(places, locale)),
  ].flatMap((place): Misfit[] => {
    const error = errorAt(place, stored)
    return error ? [{ place, error }] : []
  })
}

/** The messages are the server's, which only show where there is no text of ours. */
function errorAt(
  { path, field, block, locale, shownAt }: Place,
  content: EditedContent
): ContentError | undefined {
  if (!field) {
    return block
      ? {
          path,
          code: "unknown_block",
          message: `There is no block of type "${block.type}".`,
        }
      : undefined
  }
  if (shownAt !== undefined && !field.translatable) {
    return {
      path,
      code: "not_translatable",
      message: "This is the same in every language.",
    }
  }
  const part = partOf(content, path)
  const isTranslation = locale !== undefined || shownAt !== undefined
  const value =
    isTranslation && part !== null ? (part as { value: string }).value : part
  const problem = misfitOf(field, value)
  return problem && { path, ...problem }
}

/** Those that are on the screen as they are stored, by the place that shows them. */
export const misfitErrors = (
  misfits: Misfit[],
  content: EditedContent,
  stored: EditedContent
): Record<string, ContentError> =>
  Object.fromEntries(
    misfits
      .filter(
        ({ place: { path, block } }) =>
          (!block || content.blocks.some(({ key }) => key === block.key)) &&
          isSame(partOf(content, path), partOf(stored, path))
      )
      .map(({ place, error }) => [shownPath(place), error])
  )
