import type { Context } from "@medusajs/framework/types"
import { generateEntityId, MedusaError } from "@medusajs/framework/utils"
import {
  blockTypes,
  contentTypes,
  idPrefixOf,
  itemsIn,
  listNamed,
  listsIn,
  mapItems,
  type ContentError,
  type Definition,
  type DraftBlock,
  type DraftContent,
  type StoredContent,
} from "../../../definitions"
import type { EntryRow } from "../domain/entries"
import { InvalidContentError } from "../domain/errors"
import type { Internals } from "./internals"
import { lockKeys, read, textArray } from "./sql"

/* The ids of the blocks and the items in content. */

/** The parts of content that have blocks and items of lists. */
export type ContentWithIds = Pick<StoredContent, "fields" | "blocks">

/**
 * Refuses an id that cannot be the id of the live row of the block, or of the
 * item of a list: one without the prefix of its table, or one that another entry
 * has. An id that is not in the stored draft may be one that an undo brings
 * back. One that is stored in the same place stays: the definition can be gone,
 * or have got another table or prefix since. In a restore, `restored` has what
 * counts as stored.
 */
export async function checkIds_(
  internals: Internals,
  { id: entryId, type }: Pick<EntryRow, "id" | "type">,
  content: DraftContent,
  draft: ContentWithIds,
  restored: ContentWithIds | undefined,
  sharedContext: Context
): Promise<void> {
  const isStored = placesIn(restored ?? draft)
  refuseIds(
    type,
    content,
    (id, prefix, place) =>
      !(prefix && id.startsWith(`${prefix}_`)) && !isStored(id, place)
  )

  const known = pathsById(draft)
  const paths = pathsById(content)
  const added = [...paths.keys()].filter((id) => !known.has(id))
  if (added.length === 0) {
    return
  }
  // Two entries that add one id at once must not both find it free.
  await lockKeys(
    added.map((id) => `storefront_studio_block:${id}`),
    sharedContext
  )
  // Of the blocks, and of the items in their lists and in the entry's own. A
  // field that is not a list has nothing with an id in it.
  const taken = await read<{ id: string }>(
    `select distinct ids.id #>> '{}' as id
     from storefront_studio_entry_version v,
       lateral (
         select jsonb_path_query(v.content, '$.blocks[*].id') as id
         union all
         select jsonb_path_query(v.content, '$.blocks[*].fields.*[*].id')
         union all
         select jsonb_path_query(v.content, '$.fields.*[*].id')
       ) ids
     where v.entry_id <> ? and v.deleted_at is null
       and ids.id #>> '{}' = any(${textArray(added)})`,
    [entryId, ...added],
    sharedContext
  )
  if (taken.length > 0) {
    throw new InvalidContentError(
      taken.map(({ id }) => ({
        path: `${paths.get(id)}.id`,
        code: "duplicate_id",
        message: "Another entry has this id.",
      }))
    )
  }
}

/** The path to each block and each item of a list that has an id. */
function pathsById(content: ContentWithIds): Map<string, string> {
  const paths = new Map<string, string>()
  const addItems = (
    owner: Pick<StoredContent, "fields">,
    ownerPath: string
  ) => {
    for (const { item, path } of itemsIn(owner, ownerPath)) {
      if (item.id !== undefined) {
        paths.set(item.id, path)
      }
    }
  }
  addItems(content, "")
  content.blocks.forEach((block, index) => {
    const blockPath = `blocks.${block.id ?? index}`
    if (block.id !== undefined) {
      paths.set(block.id, blockPath)
    }
    addItems(block, blockPath)
  })
  return paths
}

/** Where an id is: that of a block, or of an item in a list. */
type IdPlace = {
  /** The block, or the one with the list. Missing for a list of the entry's own. */
  block?: DraftBlock
  /** The name of the field that an item is in. */
  list?: string
}

/**
 * Tells whether this content has an id in the same place: that of a block of the
 * same type, or in the same list of the entry or of the same block.
 */
function placesIn(
  stored: ContentWithIds
): (id: string, place: IdPlace) => boolean {
  const blocksById = new Map(stored.blocks.map((block) => [block.id, block]))
  const isIn = (
    owner: Pick<StoredContent, "fields">,
    list: string,
    id: string
  ) =>
    listsIn(owner).some(
      ([name, items]) => name === list && items.some((item) => item.id === id)
    )
  return (id, { block, list }) => {
    if (!block) {
      return list !== undefined && isIn(stored, list, id)
    }
    const before = block.id === undefined ? undefined : blocksById.get(block.id)
    if (before?.type !== block.type) {
      return false
    }
    return list === undefined || isIn(before, list, id)
  }
}

/**
 * Asks for each block and each item of a list whether its id is refused, with the
 * prefix that it should have, if there is a table for it. As in the content check,
 * a refused id is not in the path: its position is.
 */
export function refuseIds(
  type: string,
  content: DraftContent,
  isRefused: (id: string, prefix: string | undefined, place: IdPlace) => boolean
): void {
  const errors: ContentError[] = []
  /** Returns the path of what has the id. */
  const check = (
    id: string | undefined,
    place: IdPlace,
    parentPath: string,
    index: number
  ): string => {
    const prefix = rowPrefixOf(
      place.block ? blockTypes.get(place.block.type) : contentTypes.get(type),
      place.list
    )
    if (id === undefined || !isRefused(id, prefix, place)) {
      return `${parentPath}.${id ?? index}`
    }
    const path = `${parentPath}.${index}`
    errors.push({
      path: `${path}.id`,
      code: "invalid_id",
      message:
        "This id cannot be used here. Leave it out to add something new.",
    })
    return path
  }
  const checkItems = (
    owner: Pick<StoredContent, "fields">,
    block: DraftBlock | undefined,
    fieldsPath: string
  ) => {
    for (const [list, items] of listsIn(owner)) {
      items.forEach((item, index) =>
        check(item.id, { block, list }, `${fieldsPath}.${list}`, index)
      )
    }
  }
  checkItems(content, undefined, "fields")
  content.blocks.forEach((block, index) => {
    const path = check(block.id, { block }, "blocks", index)
    checkItems(block, block, `${path}.fields`)
  })
  if (errors.length > 0) {
    throw new InvalidContentError(errors)
  }
}

/**
 * Gives each new block, and each new item of a list, an id with its table's
 * prefix, for its live row.
 */
export function withIds(type: string, content: DraftContent): DraftContent {
  const withItemIds = <Owner extends Pick<StoredContent, "fields">>(
    owner: Owner,
    definition: Definition | undefined
  ): Owner =>
    mapItems(owner, (item, list) => ({
      ...item,
      id: item.id ?? newId(definition, list),
    }))
  return {
    ...withItemIds(content, contentTypes.get(type)),
    blocks: content.blocks.map((block) => {
      const definition = blockTypes.get(block.type)
      return {
        ...withItemIds(block, definition),
        id: block.id ?? newId(definition),
      }
    }),
  }
}

function newId(definition: Definition | undefined, list?: string): string {
  const prefix = rowPrefixOf(definition, list)
  if (!prefix) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      `The type "${definition?.type}"${list ? `, in "${list}",` : ""} has no table with an id prefix.`
    )
  }
  return generateEntityId(undefined, prefix)
}

/**
 * Of the table of a content type or a block, or of one of its lists. `undefined`
 * when there is no such type or list any more.
 */
function rowPrefixOf(
  definition: Definition | undefined,
  list?: string
): string | undefined {
  const model =
    list === undefined ? definition?.model : listNamed(definition, list)?.model
  return model === undefined ? undefined : idPrefixOf(model)
}
