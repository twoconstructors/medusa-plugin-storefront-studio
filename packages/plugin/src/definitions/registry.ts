import type { DmlEntity } from "@medusajs/framework/utils"
import * as ownModels from "../modules/storefront-studio/models"
import { callToActionBlock } from "./blocks/call-to-action"
import { faqBlock } from "./blocks/faq"
import { heroBlock } from "./blocks/hero"
import { imageWithTextBlock } from "./blocks/image-with-text"
import { productGridBlock } from "./blocks/product-grid"
import { richTextBlock } from "./blocks/rich-text"
import { pageType } from "./content-types/page"
import type { ContentTypeDefinition, Definition } from "./define"

/** A block that a store defines, with the models that its definition names. */
export type StoreBlock = {
  definition: Definition
  models: DmlEntity<any, any>[]
}

/** What the plugin has to know of a model, read from the model itself. */
type ModelFacts = { idPrefix: string; translatable: ReadonlySet<string> }

/** In the order in which an editor is offered them. */
const OWN_BLOCKS: Definition[] = [
  heroBlock,
  productGridBlock,
  imageWithTextBlock,
  richTextBlock,
  faqBlock,
  callToActionBlock,
]

const types = new Map<string, Definition>()
const modelFacts = new Map<string, ModelFacts>()

export const contentTypes: ReadonlyMap<string, ContentTypeDefinition> = new Map(
  [[pageType.type, pageType]]
)

/**
 * The plugin's own blocks and then the store's. Which ones there are is known
 * when the plugin's service is created, so read it when it is needed, and not
 * when a file is loaded.
 */
export const blockTypes: ReadonlyMap<string, Definition> = types

/** Puts these blocks, which must have been checked, in place of the store's. */
export function fillRegistry(storeBlocks: StoreBlock[]): void {
  types.clear()
  modelFacts.clear()
  for (const model of [
    ...Object.values(ownModels),
    ...storeBlocks.flatMap(({ models }) => models),
  ]) {
    modelFacts.set(model.name, factsOf(model))
  }
  for (const definition of [
    ...OWN_BLOCKS,
    ...storeBlocks.map((block) => block.definition),
  ]) {
    types.set(definition.type, definition)
  }
}

/** Whether the field's column is marked `translatable()` in the model. */
export function isTranslatable(model: string, field: string): boolean {
  return modelFacts.get(model)?.translatable.has(field) ?? false
}

/** What the ids of the model's rows start with, before the `_`. */
export function idPrefixOf(model: string): string | undefined {
  return modelFacts.get(model)?.idPrefix
}

export function factsOf(model: DmlEntity<any, any>): ModelFacts {
  const columns = columnsOf(model)
  return {
    idPrefix: String(columns.get("id")?.dataType.options?.prefix ?? ""),
    translatable: new Set(
      [...columns].flatMap(([name, { dataType }]) =>
        dataType.options?.translatable ? [name] : []
      )
    ),
  }
}

/** A column as its model describes it. */
export type Column = {
  dataType: { name: string; options?: Record<string, unknown> }
  nullable: boolean
  defaultValue?: unknown
  computed?: boolean
}

/** The columns of a model by their names, without its relations to others. */
export function columnsOf(model: DmlEntity<any, any>): Map<string, Column> {
  const schema: Record<string, { parse(name: string): object }> =
    model.parse().schema
  return new Map(
    Object.entries(schema).flatMap(([name, property]): [string, Column][] => {
      const parsed = property.parse(name)
      return "dataType" in parsed ? [[name, parsed as Column]] : []
    })
  )
}

fillRegistry([])
