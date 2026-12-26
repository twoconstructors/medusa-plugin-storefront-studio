// Without Medusa's framework, because the admin uses this too.
import type { BlockValues, DraftItem } from "./content"

/** In one list of a block. */
export const MAX_ITEMS = 100

type WithLists = { fields: BlockValues }

/**
 * The lists of a block by the name of their field. They are known by their form,
 * so this also finds those of a block whose type there is no longer.
 */
export function listsIn({
  fields,
}: WithLists): [name: string, items: DraftItem[]][] {
  return Object.entries(fields).flatMap(
    ([name, value]): [string, DraftItem[]][] =>
      Array.isArray(value) ? [[name, value]] : []
  )
}

/**
 * All items of a block, with the path that leads to each. As for a block, the
 * position stands in for an id that is missing.
 */
export function itemsIn(
  block: WithLists,
  blockPath: string
): { list: string; item: DraftItem; path: string }[] {
  return listsIn(block).flatMap(([list, items]) =>
    items.map((item, index) => ({
      list,
      item,
      path: `${blockPath}.fields.${list}.${item.id ?? index}`,
    }))
  )
}

/** The same block with its items changed. */
export function mapItems<Block extends WithLists>(
  block: Block,
  map: (item: DraftItem, list: string) => DraftItem
): Block {
  const lists = listsIn(block)
  return lists.length === 0
    ? block
    : {
        ...block,
        fields: {
          ...block.fields,
          ...Object.fromEntries(
            lists.map(([list, items]) => [
              list,
              items.map((item) => map(item, list)),
            ])
          ),
        },
      }
}

/** A block for a copy, which gets ids of its own when it is saved. */
export function withoutIds<Block extends WithLists & { id?: string }>(
  block: Block
): Omit<Block, "id"> {
  const { id: _id, ...rest } = mapItems(
    block,
    ({ id: _itemId, ...item }) => item
  )
  return rest
}
