import type { ContentError, DefinitionDescription } from "../../../definitions"
import { itemIn, itemsOf } from "./blocks"
import { isInUse, itemDefinition } from "../texts/definitions"
import {
  addressAt,
  originalPath,
  ownPath,
  partOf,
  type EditedContent,
} from "./draft-parts"
import type { DraftState } from "./draft-store"
import { isSame } from "./is-same"
import { leftoverPlaces } from "./leftovers"
import type { Edit } from "./medusa-edits"
import { placesOf, shownPath, translatedPlaces, type Place } from "./places"
import { idsIn } from "../references"
import { toText } from "./to-text"

/** Why the draft could not be published. */
export type Problem = {
  error: ContentError
  /** Missing for what the editor does not show, such as the address in a removed language. */
  place?: Place
  /** What is known of a place that is not shown. */
  hidden?: Hidden
}

type Hidden = Partial<Place> & {
  /** `title` or `slug`, for a translation of those. */
  name?: string
}

/**
 * The problems of the last publish that are still there: first those in the form,
 * from top to bottom, then in the same way those in each of the languages, and
 * then the others. One in the form is gone when its value is another than the one
 * that was refused, and that of a text that was edited in Medusa when it is
 * settled.
 */
export function problemsOf(
  { content, unpublished }: Pick<DraftState<never>, "content" | "unpublished">,
  definition: DefinitionDescription,
  blockTypes: DefinitionDescription[],
  /** The codes of those that the editor can translate into. */
  locales: string[],
  /** Missing when it is not known what was edited in Medusa. */
  edits: Edit[] | undefined
): Problem[] {
  if (!unpublished) {
    return []
  }
  /** With the path that each has here. */
  const left = new Map(
    withoutRepeats(unpublished.errors.map(ofWholeList)).map((error) => [
      error,
      ownPath(error.path, unpublished.content),
    ])
  )
  const problems: Problem[] = []
  const isSolved = (place: Place, error: ContentError): boolean => {
    const isOther = isChanged(place, error, content, unpublished.content)
    if (error.code !== "changed_in_medusa" || !edits) {
      return isOther
    }
    const edit = edits.find((edit) => edit.place.path === place.path)
    // The server's word counts for the draft that it refused.
    return !edit || (isOther && edit.isSettled)
  }
  // As it was then: a block that is gone since has no problems any more.
  const places = placesOf(unpublished.content, definition, blockTypes)
  for (const place of [
    ...places,
    ...leftoverPlaces(unpublished.content, definition, blockTypes, locales),
    ...locales.flatMap((locale) => translatedPlaces(places, locale)),
  ]) {
    for (const [error, path] of left) {
      if (
        path === place.path &&
        // That is settled above the form, and not where the text is left over.
        !(place.shownAt && error.code === "changed_in_medusa")
      ) {
        left.delete(error)
        const product = productIn(error, place, unpublished.content)
        if (product === undefined) {
          if (!isSolved(place, error)) {
            problems.push({ error, place })
          }
        } else if (isStillChosen(product, place, content)) {
          problems.push({
            error,
            place: { ...place, path: `${place.path}.${product}`, product },
          })
        }
      }
    }
  }
  if (edits) {
    // In a language that cannot be chosen: only to settle them, the editor has a
    // place for these too.
    for (const [error, path] of left) {
      const place = edits.find((edit) => edit.place.path === path)?.place
      if (error.code === "changed_in_medusa") {
        left.delete(error)
        if (place && !isSolved(place, error)) {
          problems.push({ error, place })
        }
      }
    }
  }
  for (const error of left.keys()) {
    const hidden = hiddenOf(error.path, unpublished.content, {
      definition,
      blockTypes,
    })
    const { block, item } = hidden
    const now = block ? blockOf(content, block.key) : content
    if (now && (!item || itemIn(now, item.key))) {
      problems.push({ error, hidden })
    }
  }
  // Named as they are now.
  return problems.map(({ error, place, hidden }) => ({
    error,
    ...(place && { place: withBlockOf(content, place) }),
    ...(hidden && { hidden: withBlockOf(content, hidden) }),
  }))
}

/** By the path where the form shows them. Of several at one place, the first. */
export function errorsByPath(
  problems: Problem[]
): Record<string, ContentError> {
  const errors: Record<string, ContentError> = {}
  for (const { error, place } of problems) {
    if (place) {
      errors[shownPath(place)] ??= error
    }
  }
  return errors
}

/**
 * What is no item, such as a product from when the field had those, has no place
 * of its own. The list as a whole does not fit then.
 */
const ofWholeList = (error: ContentError): ContentError => ({
  ...error,
  path: error.path.replace(/^((?:blocks\.[^.]+\.)?fields\.[^.]+)\.\d+$/, "$1"),
})

/**
 * Two deleted sales channels are two errors with one text. Two deleted products
 * are two problems: only the message says which product each is about.
 */
const withoutRepeats = (errors: ContentError[]): ContentError[] =>
  errors.filter(
    ({ path, code, message }, index) =>
      errors.findIndex(
        (other) =>
          other.path === path &&
          other.code === code &&
          (code !== UNKNOWN_PRODUCT || other.message === message)
      ) === index
  )

const UNKNOWN_PRODUCT = "unknown_product"

const productsAt = (content: EditedContent, path: string): string[] =>
  idsIn(partOf(content, path))

/** The product that an error is about, if it is about one of several. */
const productIn = (
  { code, message }: ContentError,
  { path }: Place,
  refused: EditedContent
): string | undefined =>
  code === UNKNOWN_PRODUCT
    ? productsAt(refused, path).find((id) => message.includes(`"${id}"`))
    : undefined

const isStillChosen = (
  product: string,
  place: Place,
  content: EditedContent
): boolean =>
  counts(place, UNKNOWN_PRODUCT, content) &&
  productsAt(content, place.path).includes(product)

/** What is not asked of a field that does not count beside what others have now. */
const WHILE_IN_USE = ["required", UNKNOWN_PRODUCT, "unknown_collection"]

/** Whether the field is still there, and the code still about it. */
function counts(
  { field, definition, block, item }: Place,
  code: string,
  content: EditedContent
): boolean {
  const now = block ? blockOf(content, block.key) : content
  const owner = item ? itemIn(now, item.key) : now
  return (
    owner !== undefined &&
    (!field ||
      !definition ||
      !WHILE_IN_USE.includes(code) ||
      isInUse(definition, field, owner.fields))
  )
}

const blockOf = ({ blocks }: EditedContent, key: string) =>
  blocks.find((block) => block.key === key)

const withBlockOf = <Any extends Partial<Place>>(
  content: EditedContent,
  place: Any
): Any => {
  const block = place.block && blockOf(content, place.block.key)
  return {
    ...place,
    ...(place.block && { block }),
    ...(place.item && {
      item: itemIn(place.block ? block : content, place.item.key),
    }),
  }
}

/**
 * Whether the value at the place is another one now, or its block or item is gone.
 * A field that is needed only beside others is not when those are empty, or when
 * they have another value than it needs.
 */
function isChanged(
  place: Place,
  { code }: ContentError,
  content: EditedContent,
  refused: EditedContent
): boolean {
  const { path, field, definition } = place
  if (!counts(place, code, content)) {
    return true
  }
  if (originalPath(path) === "slug") {
    // The original's can be the one that a language needs another for.
    return addressAt(content, path) !== addressAt(refused, path)
  }
  if (!isSame(partOf(content, path), partOf(refused, path))) {
    return true
  }
  const group =
    code === "incomplete_group" && field
      ? definition?.together.find((names) => names.includes(field.name))
      : undefined
  const start = path.slice(0, path.lastIndexOf(".") + 1)
  return (
    group?.every(
      (name) => toText(partOf(content, start + name)).trim() === ""
    ) ?? false
  )
}

/**
 * Reads what a path is about that is not in the form: a language that the store
 * does not have any more, or a whole block or item.
 */
function hiddenOf(
  path: string,
  content: EditedContent,
  {
    definition,
    blockTypes,
  }: { definition: DefinitionDescription; blockTypes: DefinitionDescription[] }
): Hidden {
  const inBlock = /^blocks\.([^.]+)\.(.+)$/.exec(path)
  const block = inBlock
    ? content.blocks.find(({ id }) => id === inBlock[1])
    : undefined
  const owner = inBlock
    ? blockTypes.find(({ type }) => type === block?.type)
    : definition
  const inOwner = inBlock?.[2] ?? path
  const inList = /^fields\.([^.]+)(.*)$/.exec(inOwner)
  if (inList) {
    const [, name = "", inItem = ""] = inList
    const field = owner?.fields.find((field) => field.name === name)
    const locale = /\.translations\.([^.]+)\./.exec(inItem)?.[1]
    const item = itemsOf(inBlock ? block : content, name).find(({ id }) =>
      inItem.startsWith(`.${id}.`)
    )
    if (owner && field && item) {
      const definition = itemDefinition(owner, field)
      const own = inItem.slice(inItem.lastIndexOf(".") + 1)
      return {
        block,
        item,
        definition,
        field: definition.fields.find((field) => field.name === own),
        locale,
      }
    }
    return { block, definition: owner, field, name, locale }
  }
  const [, locale, name] =
    /^translations\.([^.]+)\.(?:fields\.)?(.+)$/.exec(inOwner) ?? []
  return {
    block,
    definition: owner,
    field: owner?.fields.find((field) => field.name === name),
    name,
    locale,
  }
}
