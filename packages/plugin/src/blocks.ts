/**
 * What a store needs to define a block of its own. Its Medusa config imports this
 * file, so it loads neither the plugin's service nor its models or its screens.
 */
import type { DmlEntity } from "@medusajs/framework/utils"
import type { FieldDefinition, ListDefinition } from "./definitions/fields"

export { field } from "./definitions/fields"
export {
  blockColumns,
  itemColumns,
} from "./modules/storefront-studio/columns"

type Model = DmlEntity<any, any>

type BlockFields = Record<string, FieldDefinition | ListDefinition<Model>>

/** A block of a store, for the option `blocks` of the plugin. */
export type BlockDefinition<Fields extends BlockFields = BlockFields> = {
  /** Names the block in stored pages and in the Store API. Never change it. */
  type: string
  /** What editors call it. */
  label: string
  /** Says in one sentence what it is for, where an editor chooses it. */
  description?: string
  /** The name of the store's module that has the models. */
  module: string
  /** Has `blockColumns` and a column for each field that is not a list. */
  model: Model
  /** In the order of the form, each made with `field`. */
  fields: Fields
  /** Groups of fields that are all filled in or all empty when published. */
  together?: (keyof Fields & string)[][]
}

/** Describes a block. The plugin checks it when the server starts. */
export function defineBlock<Fields extends BlockFields>(
  definition: BlockDefinition<Fields>
): BlockDefinition<Fields> {
  return definition
}
