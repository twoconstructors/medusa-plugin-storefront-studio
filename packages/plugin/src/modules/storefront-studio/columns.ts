import { model } from "@medusajs/framework/utils"

/**
 * Use this for every model rather than `model.define`. Rows are deleted for good, so
 * it leaves out the index on `deleted_at`. Medusa before 2.24.2 cannot leave it out,
 * and there only the model names that index: the migrations never make it.
 */
export const defineModel = ((name, columns) => {
  const entity = model.define(name, columns)
  const { skipDeletedAtIndex } = entity as {
    skipDeletedAtIndex?: () => unknown
  }
  skipDeletedAtIndex?.call(entity)
  return entity
}) as typeof model.define

/**
 * The columns every table of an entry has. The id prefix must be different for
 * each model: with a shared one, Medusa's cache takes one type for another.
 */
export const entryColumns = (idPrefix: string) => ({
  id: model.id({ prefix: idPrefix }).primaryKey(),
  entry_id: model.text(),
})

/** The columns every block's table has. */
export const blockColumns = (idPrefix: string) => ({
  ...entryColumns(idPrefix),
  /** The block's place on the page, across the tables of all block types. */
  rank: model.number(),
  /** `null` for all languages. The original is `"original"`. */
  locales: model.array().nullable(),
})

/** The columns every table for the items of a content type's list has. */
export const entryItemColumns = (idPrefix: string) => ({
  ...entryColumns(idPrefix),
  /** The item's place in its list. */
  rank: model.number(),
})

/** The columns every table for the items of a block's list has. */
export const itemColumns = (idPrefix: string) => ({
  ...entryColumns(idPrefix),
  block_id: model.text(),
  /** The item's place in its list. */
  rank: model.number(),
})
