import type {
  ContentError,
  DefinitionDescription,
  FieldDescription,
} from "../../definitions"
import type { EditedBlock } from "./blocks"
import {
  blockFieldPath,
  isSame,
  partOf,
  type DraftState,
  type EditedContent,
} from "./draft-store"

/** A place in the form that a problem can be at. */
export type Place = {
  /** As `DraftStore` has it, with a block's key and not its id. */
  path: string
  /** Missing for the title, the address and the sales channels. */
  field?: FieldDescription
  definition?: DefinitionDescription
  /** Missing for what is the entry's own. */
  block?: EditedBlock
}

/** Why the draft could not be published. */
export type Problem = {
  error: ContentError
  /** Missing for what the editor does not show, such as a translation. */
  place?: Place
  /** What is known of a place that is not shown. */
  hidden?: Hidden
}

type Hidden = Partial<Place> & {
  /** `title` or `slug`, for a translation of those. */
  name?: string
  locale?: string
}

/**
 * The problems of the last publish that are still there: first those in the form,
 * from top to bottom, and then the others. One in the form is gone when its value
 * is another than the one that was refused.
 */
export function problemsOf(
  { content, unpublished }: Pick<DraftState<never>, "content" | "unpublished">,
  definition: DefinitionDescription,
  blockTypes: DefinitionDescription[]
): Problem[] {
  if (!unpublished) {
    return []
  }
  const left = new Set(withoutRepeats(unpublished.errors))
  const problems: Problem[] = []
  // As it was then: a block that is gone since has no problems any more.
  for (const place of placesOf(unpublished.content, definition, blockTypes)) {
    const path = place.block
      ? `blocks.${place.block.id}.fields.${place.field?.name}`
      : place.path
    for (const error of left) {
      if (error.path === path) {
        left.delete(error)
        if (!isChanged(place, error, content, unpublished.content)) {
          problems.push({ error, place })
        }
      }
    }
  }
  for (const error of left) {
    const hidden = hiddenOf(error.path, unpublished.content, {
      definition,
      blockTypes,
    })
    if (!hidden.block || blockOf(content, hidden.block.key)) {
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
): Any =>
  place.block
    ? { ...place, block: blockOf(content, place.block.key) }
    : place

/** From top to bottom, as in the form of a page that was never published. */
function placesOf(
  { blocks }: EditedContent,
  definition: DefinitionDescription,
  blockTypes: DefinitionDescription[]
): Place[] {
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

/** The fields that the editor shows, which are not the images. */
const fieldsOf = (definition: DefinitionDescription | undefined) =>
  definition
    ? definition.fields
        .filter(({ kind }) => kind !== "image")
        .map((field) => ({ field, definition }))
    : []

/**
 * Whether the value at the place is another one now, or the block is gone. A
 * field that is needed only beside others is not when those are empty.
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

/** Reads what the path of a translation, or of a whole block, is about. */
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
  const [, locale, name] =
    /^translations\.([^.]+)\.(?:fields\.)?(.+)$/.exec(inBlock?.[2] ?? path) ?? []
  return {
    block,
    definition: owner,
    field: owner?.fields.find((field) => field.name === name),
    name,
    locale,
  }
}
