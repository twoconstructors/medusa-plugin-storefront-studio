import type { ContentError, DefinitionDescription } from "../../definitions"
import { itemIn, itemsOf } from "./blocks"
import { itemDefinition } from "./definitions"
import {
  addressAt,
  isSame,
  originalPath,
  ownPath,
  partOf,
  type EditedContent,
} from "./draft-parts"
import type { DraftState } from "./draft-store"
import type { Edit } from "./medusa-edits"
import { placesOf, translatedPlaces, type Place } from "./places"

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
    withoutRepeats(unpublished.errors).map((error) => [
      error,
      ownPath(error.path, unpublished.content.blocks),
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
    ...locales.flatMap((locale) => translatedPlaces(places, locale)),
  ]) {
    for (const [error, path] of left) {
      if (path === place.path) {
        left.delete(error)
        if (!isSolved(place, error)) {
          problems.push({ error, place })
        }
      }
    }
  }
  if (edits) {
    // In a language that cannot be chosen: only to settle them, the editor has a
    // place for these too.
    for (const [error, path] of left) {
      const place = edits.find((edit) => edit.place.path === path)?.place
      // One in an item of a list is not in `edits`, because it has no place.
      if (error.code === "changed_in_medusa" && !IN_BLOCK_FIELD.test(path)) {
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
    const now = block && blockOf(content, block.key)
    if (!block || (now && (!item || itemIn(now, item.key)))) {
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

/** What is translated in a block, but in an item of a list, is not at a field. */
const IN_BLOCK_FIELD = /^blocks\.[^.]+\.fields\./

/** Of several at one place, the first. */
export function errorsByPath(
  problems: Problem[]
): Record<string, ContentError> {
  const errors: Record<string, ContentError> = {}
  for (const { error, place } of problems) {
    if (place) {
      errors[place.path] ??= error
    }
  }
  return errors
}

/** Two deleted sales channels are two errors with one text. */
const withoutRepeats = (errors: ContentError[]): ContentError[] =>
  errors.filter(
    ({ path, code }, index) =>
      errors.findIndex(
        (other) => other.path === path && other.code === code
      ) === index
  )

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
    ...(place.item && { item: itemIn(block, place.item.key) }),
  }
}

/**
 * Whether the value at the place is another one now, or its block or item is gone.
 * A field that is needed only beside others is not when those are empty.
 */
function isChanged(
  { path, field, definition, block }: Place,
  { code }: ContentError,
  content: EditedContent,
  refused: EditedContent
): boolean {
  if (block && !blockOf(content, block.key)) {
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
      (name) => String(partOf(content, start + name) ?? "").trim() === ""
    ) ?? false
  )
}

/**
 * Reads what a path is about that is not in the form: a language that the store
 * does not have any more, a translation in a list, or a whole block or item.
 */
function hiddenOf(
  path: string,
  { blocks }: EditedContent,
  {
    definition,
    blockTypes,
  }: { definition: DefinitionDescription; blockTypes: DefinitionDescription[] }
): Hidden {
  const inBlock = /^blocks\.([^.]+)\.(.+)$/.exec(path)
  const block = inBlock
    ? blocks.find(({ id }) => id === inBlock[1])
    : undefined
  const owner = inBlock
    ? blockTypes.find(({ type }) => type === block?.type)
    : definition
  const inOwner = inBlock?.[2] ?? path
  const inList = inBlock && /^fields\.([^.]+)(.*)$/.exec(inOwner)
  if (inList) {
    const [, name, inItem] = inList
    const field = owner?.fields.find((field) => field.name === name)
    const locale = /\.translations\.([^.]+)\./.exec(inItem)?.[1]
    const item = itemsOf(block, name).find(({ id }) =>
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
