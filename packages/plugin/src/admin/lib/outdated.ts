import type { BlockDescription, DefinitionDescription } from "../../definitions"
import { listsIn } from "../../definitions/items"
import {
  blockPath,
  blockTypePath,
  localeOf,
  partOf,
  translationOf,
  translationPath,
  wholeAt,
  type EditedContent,
} from "./draft-parts"
import { isSame } from "./is-same"
import { misfitsIn, ownersIn } from "./leftovers"
import { misfitOf } from "./misfits"

/**
 * Where the stored draft has what the server would refuse as new, because the
 * definitions have changed since: blocks of a type that is gone or switched off, by
 * the path of the whole block, and fields and texts that are not allowed any more.
 */
export function outdatedPaths(
  stored: EditedContent,
  definition: DefinitionDescription,
  blockTypes: BlockDescription[]
): string[] {
  const typeOf = ({ type }: { type: string }) =>
    blockTypes.find((blockType) => blockType.type === type)
  const gone = stored.blocks.filter((block) => !typeOf(block)?.is_enabled)
  const misfits = misfitsIn(stored, definition, blockTypes, localesIn(stored))
  return [
    ...gone.map(({ key }) => blockPath(key)),
    ...misfits
      .map(({ place }) => place.path)
      // These are among the blocks above.
      .filter((path) => !gone.some(({ key }) => path === blockTypePath(key))),
    ...stored.blocks.flatMap((block) => {
      const blockType = typeOf(block)
      return blockType
        ? ownersIn(block, blockType).flatMap((owner) =>
            outdatedIn(owner, stored)
          )
        : []
    }),
  ]
}

/** Beside its misfits: fields that are gone, and texts with an old original. */
function outdatedIn(
  { owner, definition, pathOf }: ReturnType<typeof ownersIn>[number],
  stored: EditedContent
): string[] {
  const fieldOf = (name: string) =>
    definition.fields.find((field) => field.name === name)
  return [
    ...Object.keys(owner.fields)
      .filter((name) => !fieldOf(name))
      .map(pathOf),
    ...Object.entries(owner.translations).flatMap(([locale, texts]) =>
      Object.entries(texts)
        .filter(([name, { original }]) => {
          const field = fieldOf(name)
          return (
            !field ||
            // The server takes the one that the field has now, whatever it is.
            (misfitOf(field, original) !== undefined &&
              original !== partOf(stored, pathOf(name)))
          )
        })
        .map(([name]) => translationPath(pathOf(name), locale))
    ),
  ]
}

const localesIn = ({ translations, blocks }: EditedContent): string[] => [
  ...new Set(
    [
      translations,
      ...blocks.flatMap((block) => [
        block.translations,
        ...listsIn(block).flatMap(([, items]) =>
          items.map((item) => item.translations)
        ),
      ]),
    ].flatMap((texts) => Object.keys(texts))
  ),
]

/**
 * Whether a change takes out something at these paths, so that the server would not
 * take the draft from before it any more. What was only typed there is not stored.
 */
export const losesOutdated = (
  paths: string[],
  before: EditedContent,
  after: EditedContent,
  stored: EditedContent
): boolean =>
  paths.some((path) => {
    const was = valueAt(before, path)
    return isSame(was, valueAt(stored, path)) && !isSame(was, valueAt(after, path))
  })

/** Without `replaces`, which the server does not compare either. */
function valueAt(content: EditedContent, path: string): unknown {
  const whole = wholeAt(path)
  if (whole && !whole.item) {
    return content.blocks.some(({ key }) => key === whole.block)
  }
  if (localeOf(path) === undefined) {
    return partOf(content, path)
  }
  const text = translationOf(content, path)
  return text ? [text.value, text.original] : null
}
