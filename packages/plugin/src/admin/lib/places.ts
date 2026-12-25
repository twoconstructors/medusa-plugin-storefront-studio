import type {
  DefinitionDescription,
  DraftBlock,
  FieldDescription,
  FieldValue,
} from "../../definitions"
import { countTexts, textState } from "../../definitions/translation-counts"
import type { EditedBlock } from "./blocks"
import {
  blockFieldPath,
  originalPath,
  partOf,
  translationOf,
  translationPath,
  type EditedContent,
} from "./draft-parts"

/** A place in the form, for a link that leads there. */
export type Place = {
  /** As `DraftStore` has it, with a block's key and not its id. */
  path: string
  /** Missing for the title, the address and the sales channels. */
  field?: FieldDescription
  definition?: DefinitionDescription
  /** Missing for what is the entry's own. */
  block?: EditedBlock
  /** Missing for the original. */
  locale?: string
}

/**
 * From top to bottom, as in the form of a page that was never published. That has
 * no images, so they are there only when they are asked for.
 */
export function placesOf(
  { blocks }: Pick<EditedContent, "blocks">,
  definition: DefinitionDescription,
  blockTypes: DefinitionDescription[],
  { withImages = false }: { withImages?: boolean } = {}
): Place[] {
  const fieldsOf = (definition: DefinitionDescription | undefined) =>
    definition
      ? definition.fields
          .filter(({ kind }) => withImages || kind !== "image")
          .map((field) => ({ field, definition }))
      : []
  return [
    { path: "title" },
    { path: "slug" },
    ...blocks.flatMap((block) =>
      fieldsOf(blockTypes.find(({ type }) => type === block.type)).map(
        (place) => ({
          ...place,
          path: blockFieldPath(block.key, place.field.name),
          block,
        })
      )
    ),
    { path: "sales_channel_ids" },
    ...fieldsOf(definition).map((place) => ({
      ...place,
      path: `fields.${place.field.name}`,
    })),
  ]
}

/** What the form has in a language, of the places that it has in the original. */
export const translatedPlaces = (places: Place[], locale: string): Place[] =>
  places
    .filter(({ path, field }) =>
      field ? field.translatable : path === "title" || path === "slug"
    )
    .map((place) => ({
      ...place,
      path: translationPath(place.path, locale),
      locale,
    }))

/** Whether visitors see the block in the language. */
export const isShownIn = (
  { locales }: Pick<DraftBlock, "locales">,
  locale: string
): boolean => locales === null || locales.includes(locale)

/**
 * The next text without a translation: the first one after the place with the
 * path `after`, and from the top again after the last one. `undefined` when there
 * is none.
 */
export function nextMissing(
  content: EditedContent,
  definition: DefinitionDescription,
  blockTypes: DefinitionDescription[],
  locale: string,
  after?: string
): Place | undefined {
  const places = translatedPlaces(
    placesOf(content, definition, blockTypes),
    locale
  )
  const start = places.findIndex(({ path }) => path === after) + 1
  return [...places.slice(start), ...places.slice(0, start)].find(
    ({ path, field, block }) =>
      // A language can have its own links and address too, but they do not count.
      (field ? field.kind !== "link" : originalPath(path) === "title") &&
      (!block || isShownIn(block, locale)) &&
      textState(
        partOf(content, originalPath(path)) as FieldValue,
        translationOf(content, path)
      ) === "missing"
  )
}

/** How far the texts of one block are translated, as those of the page count. */
export const countBlock = (
  block: DraftBlock,
  blockTypes: DefinitionDescription[],
  locale: string
) =>
  countTexts({ title: "", slug: "", fields: {}, blocks: [block] }, [locale], {
    type: undefined,
    blockTypes,
  })[0]
