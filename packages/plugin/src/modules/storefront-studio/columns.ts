import { model } from "@medusajs/framework/utils"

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
