import type { StoredContent } from "./content"
import { isInUse, listNamed, type Definition } from "./define"
import { itemsIn } from "./items"
import { blockTypes, contentTypes } from "./registry"

/** A place in content that names products or a collection of Medusa. */
export type ProductReference = {
  kind: "products" | "collection"
  /** At least one. There may be no such product or collection. */
  ids: string[]
  /** Leads to the field, as the path of an error does. */
  path: string
}

/**
 * Every place in the content of a type that names products or a collection, found
 * through the definitions, but not one that does not count beside the others.
 */
export function productReferences(
  type: string,
  { fields, blocks }: StoredContent
): ProductReference[] {
  const inType = contentTypes.get(type)
  return [
    ...referencesIn(inType, fields, "fields"),
    ...referencesInItems(inType, { fields }, ""),
    ...blocks.flatMap((block, index) => {
      // A version can have a block of a type that there is no longer.
      const definition = blockTypes.get(block.type)
      const blockPath = `blocks.${block.id ?? index}`
      return [
        ...referencesIn(definition, block.fields, `${blockPath}.fields`),
        ...referencesInItems(definition, block, blockPath),
      ]
    }),
  ]
}

const referencesInItems = (
  definition: Pick<Definition, "fields"> | undefined,
  owner: Pick<StoredContent, "fields">,
  ownerPath: string
): ProductReference[] =>
  itemsIn(owner, ownerPath).flatMap(({ list, item, path }) =>
    referencesIn(listNamed(definition, list), item.fields, `${path}.fields`)
  )

/** None without a definition. */
function referencesIn(
  definition: Pick<Definition, "fields"> | undefined,
  values: Record<string, unknown>,
  path: string
): ProductReference[] {
  if (!definition) {
    return []
  }
  return Object.entries(definition.fields).flatMap(
    ([name, field]): ProductReference[] => {
      const { kind } = field
      if (
        (kind !== "products" && kind !== "collection") ||
        !isInUse(definition, field, values)
      ) {
        return []
      }
      // One from when the field was of another kind has no ids: its own problem is
      // reported already.
      const parsed = field.parse(values[name] ?? field.empty)
      const ids = ["value" in parsed ? parsed.value : []]
        .flat()
        .filter((id): id is string => typeof id === "string" && id !== "")
      return ids.length > 0 ? [{ kind, ids, path: `${path}.${name}` }] : []
    }
  )
}
