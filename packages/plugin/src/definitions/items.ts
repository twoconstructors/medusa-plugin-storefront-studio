// Without Medusa's framework, because the admin uses this too.
import type { DraftItem } from "./content"
import type { FieldValue } from "./fields"

/** In one list of a block. */
export const MAX_ITEMS = 100

/** In the editor, an item has more than in a draft. */
type WithLists<Item extends DraftItem = DraftItem> = {
  fields: Record<string, FieldValue | Item[]>
}

/**
 * Whether a value is a list of items, by its form. Chosen products are texts, but
 * without any they cannot be told from a list without items.
 */
export const isItems = <Item extends DraftItem>(
  value: FieldValue | Item[] | undefined
): value is Item[] =>
  Array.isArray(value) && value.every((item) => typeof item !== "string")

/**
 * The lists of a block that have items, by the name of their field. They are known
 * by their form, so this also finds those of a block whose type there is no longer.
 */
export function listsIn<Item extends DraftItem>({
  fields,
}: WithLists<Item>): [name: string, items: Item[]][] {
  return Object.entries(fields).flatMap(
    ([name, value]): [string, Item[]][] =>
      isItems(value) && value.length > 0 ? [[name, value]] : []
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
export function mapItems<
  Block extends WithLists<Item>,
  Item extends DraftItem = DraftItem,
>(block: Block, map: (item: Item, list: string) => DraftItem): Block {
  const lists = listsIn<Item>(block)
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

/** The same block without the lists that are not among these. */
export function withListsOf<Block extends WithLists>(
  block: Block,
  known: string[]
): Block {
  const gone = listsIn(block).flatMap(([name]) =>
    known.includes(name) ? [] : [name]
  )
  return gone.length === 0
    ? block
    : {
        ...block,
        fields: Object.fromEntries(
          Object.entries(block.fields).filter(([name]) => !gone.includes(name))
        ),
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
