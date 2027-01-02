import type {
  DefinitionDescription,
  DraftBlock,
  DraftItem,
  FieldDescription,
  FieldValue,
} from "../../../definitions"
import { countTexts, textState } from "../../../definitions/translation-counts"
import {
  itemsOf,
  type EditedBlock,
  type EditedItem,
  type ListOwner,
} from "./blocks"
import { itemDefinition } from "../texts/definitions"
import {
  blockFieldPath,
  blockTypePath,
  itemFieldPath,
  originalPath,
  ownFieldPath,
  partOf,
  translationOf,
  translationPath,
  type EditedContent,
} from "./draft-parts"
import { isForSearch } from "./edited-type"

/** A place in the form, for a link that leads there. */
export type Place = {
  /** As `DraftStore` has it, with a block's key and not its id. */
  path: string
  /**
   * Where the form shows it, if that is not at its own path: a translation that is
   * left over is below the fields of the original.
   */
  shownAt?: string
  /** Missing for the title, the address, the sales channels and a whole block. */
  field?: FieldDescription
  /** Of what the field is in: of the item for one that is in an item. */
  definition?: DefinitionDescription
  /** Missing for what is the entry's own. */
  block?: EditedBlock
  /** The item of a list that the field is in, if it is in one. */
  item?: EditedItem
  /** The id of one of the products that the field has, if it is about that one. */
  product?: string
  /** Missing for the original. */
  locale?: string
}

/** The `data-path` of what shows it. */
export const shownPath = ({ path, shownAt = path }: Place): string => shownAt

/**
 * From top to bottom, as in the form of a page that was never published, or in that
 * of an entry without a title and an address of its own. The entry's own fields are
 * above its blocks, except those for search engines, which are under Settings. A list has a place of its own, before those of its items. A block of a type
 * that there is no longer has only one, which is its row.
 */
export function placesOf(
  content: Pick<EditedContent, "fields" | "blocks">,
  definition: DefinitionDescription,
  blockTypes: DefinitionDescription[]
): Place[] {
  const inBlocks = content.blocks.flatMap((block): Place[] => {
    const blockType = blockTypes.find(({ type }) => type === block.type)
    return blockType
      ? placesIn(
          block,
          blockType,
          (name) => blockFieldPath(block.key, name),
          block
        )
      : [{ path: blockTypePath(block.key), block }]
  })
  const ownOf = (isShown: (field: FieldDescription) => boolean) =>
    placesIn(
      content,
      { ...definition, fields: definition.fields.filter(isShown) },
      ownFieldPath
    )
  return definition.is_addressed === false
    ? [...ownOf(() => true), ...inBlocks]
    : [
        { path: "title" },
        { path: "slug" },
        ...ownOf(({ name }) => !isForSearch(name)),
        ...inBlocks,
        { path: "sales_channel_ids" },
        ...ownOf(({ name }) => isForSearch(name)),
      ]
}

/** Of the fields of a block or of the entry itself, and of the items in their lists. */
const placesIn = (
  owner: ListOwner,
  definition: DefinitionDescription,
  pathOf: (name: string) => string,
  /** The owner, if that is a block. */
  block?: EditedBlock
): Place[] =>
  definition.fields.flatMap((field): Place[] => {
    const path = pathOf(field.name)
    const ofItem =
      field.kind === "list" ? itemDefinition(definition, field) : undefined
    const inBlock = block && { block }
    return [
      { path, field, definition, ...inBlock },
      ...(ofItem ? itemsOf(owner, field.name) : []).flatMap((item) =>
        (ofItem?.fields ?? []).map((field) => ({
          path: itemFieldPath(path, item.key, field.name),
          field,
          definition: ofItem,
          ...inBlock,
          item,
        }))
      ),
    ]
  })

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
      // A language can have its own links, images and address too, but they do
      // not count.
      (field
        ? field.kind !== "link" && field.kind !== "image"
        : originalPath(path) === "title") &&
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

/** The same of one item in a list of a block, or of the entry itself. */
export const countItem = (
  /** The languages that the block is in. The entry itself is in all of them. */
  { locales = null }: Partial<Pick<DraftBlock, "locales">>,
  list: string,
  item: DraftItem,
  /** That of the block, or of the entry. */
  definition: DefinitionDescription,
  locale: string
) =>
  countBlock(
    {
      type: definition.type,
      locales,
      fields: { [list]: [item] },
      translations: {},
    },
    [definition],
    locale
  )
