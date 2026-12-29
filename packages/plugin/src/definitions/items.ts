// Without Medusa's framework, because the admin uses this too.
import type { DraftItem } from "./content"
import type { FieldValue } from "./fields"

/** In one list. */
export const MAX_ITEMS = 100

/**
 * What can have lists: an entry with its type's own fields, or a block. In the
 * editor, an item has more than in a draft.
 */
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
 * The lists that have items, by the name of their field. They are known by their
 * form, so this also finds those of a block whose type there is no longer.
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
 * All items of a block, or those of an entry's own fields, whose path is `""`,
 * with the path that leads to each. As for a block, the position stands in for an
 * id that is missing.
 */
export function itemsIn(
  owner: WithLists,
  ownerPath: string
): { list: string; item: DraftItem; path: string }[] {
  const fieldsPath = ownerPath === "" ? "fields" : `${ownerPath}.fields`
  return listsIn(owner).flatMap(([list, items]) =>
    items.map((item, index) => ({
      list,
      item,
      path: `${fieldsPath}.${list}.${item.id ?? index}`,
    }))
  )
}

/** The same entry or block with its items changed. */
export function mapItems<
  Owner extends WithLists<Item>,
  Item extends DraftItem = DraftItem,
>(owner: Owner, map: (item: Item, list: string) => DraftItem): Owner {
  const lists = listsIn<Item>(owner)
  return lists.length === 0
    ? owner
    : {
        ...owner,
        fields: {
          ...owner.fields,
          ...Object.fromEntries(
            lists.map(([list, items]) => [
              list,
              items.map((item) => map(item, list)),
            ])
          ),
        },
      }
}

/** The same entry or block without the lists that are not among these. */
export function withListsOf<Owner extends WithLists>(
  owner: Owner,
  known: string[]
): Owner {
  const gone = listsIn(owner).flatMap(([name]) =>
    known.includes(name) ? [] : [name]
  )
  return gone.length === 0
    ? owner
    : {
        ...owner,
        fields: Object.fromEntries(
          Object.entries(owner.fields).filter(([name]) => !gone.includes(name))
        ),
      }
}

/** Of a copy, whose items get ids of their own when it is saved. */
export const withoutItemIds = <Owner extends WithLists>(owner: Owner): Owner =>
  mapItems(owner, ({ id: _id, ...item }) => item)

/** A block for a copy, which gets ids of its own when it is saved. */
export function withoutIds<Block extends WithLists & { id?: string }>(
  block: Block
): Omit<Block, "id"> {
  const { id: _id, ...rest } = withoutItemIds(block)
  return rest
}
