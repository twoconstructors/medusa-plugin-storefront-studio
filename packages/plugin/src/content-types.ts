/**
 * What a store needs to define a content type of its own. Its Medusa config imports
 * this file, so it loads neither the plugin's service nor its models or its screens.
 */
import type { DmlEntity } from "@medusajs/framework/utils"
import type { FieldDefinition, ListDefinition } from "./definitions/fields"

export { field } from "./definitions/fields"
export {
  entryColumns,
  entryItemColumns,
} from "./modules/storefront-studio/columns"

type Model = DmlEntity<any, any>

type TypeFields = Record<string, FieldDefinition | ListDefinition<Model>>

/** A content type of a store, for the option `contentTypes` of the plugin. */
export type StoreContentType<Fields extends TypeFields = TypeFields> = {
  /**
   * Names the type in stored entries, in links to them and in the Store API. Never
   * change it.
   */
  type: string
  /** What editors call one entry, such as "Shop location". */
  label: string
  /** What editors call several entries, such as "Shop locations". */
  plural: string
  /** The name of the store's module that has the models. */
  module: string
  /** Has `entryColumns` and a column for each field that is not a list. */
  model: Model
  /**
   * In the order of the form, each made with `field`. Every entry has a title, an
   * address and sales channels besides them.
   */
  fields: Fields
  /** Groups of fields that are all filled in or all empty when published. */
  together?: (keyof Fields & string)[][]
  /**
   * Where a storefront has the entries' pages, with `:slug` for an entry's address,
   * such as `"/locations/:slug"`.
   */
  path: string
  /** Whether an entry has blocks, as a page does. `true` when it is left out. */
  hasBlocks?: boolean
}

/** Describes a content type. The plugin checks it when the server starts. */
export function defineContentType<Fields extends TypeFields>(
  definition: StoreContentType<Fields>
): StoreContentType<Fields> {
  return definition
}
