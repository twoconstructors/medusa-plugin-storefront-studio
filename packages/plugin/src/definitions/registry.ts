import type { DmlEntity } from "@medusajs/framework/utils"
import * as ownModels from "../modules/storefront-studio/models"
import { callToActionBlock } from "./blocks/call-to-action"
import { contactFormBlock } from "./blocks/contact-form"
import { faqBlock } from "./blocks/faq"
import { heroBlock } from "./blocks/hero"
import { imageWithTextBlock } from "./blocks/image-with-text"
import { productGridBlock } from "./blocks/product-grid"
import { richTextBlock } from "./blocks/rich-text"
import { categoryType } from "./content-types/category"
import { collectionType } from "./content-types/collection"
import { menuType } from "./content-types/menu"
import { pageType } from "./content-types/page"
import { postType } from "./content-types/post"
import { postCategoryType } from "./content-types/post-category"
import { productType } from "./content-types/product"
import { settingsType } from "./content-types/settings"
import type { ContentTypeDefinition, Definition } from "./define"

/** What a store defines, with the models that its definition names. */
type OfStore<Defined extends Definition> = {
  definition: Defined
  /** The name of the store's module that has the models. */
  module: string
  models: DmlEntity<any, any>[]
}

export type StoreBlock = OfStore<Definition>
export type StoreType = OfStore<ContentTypeDefinition>

/** What the plugin has to know of a model, read from the model itself. */
type ModelFacts = { idPrefix: string; translatable: ReadonlySet<string> }

/** In the order in which an editor is offered them. */
const OWN_BLOCKS: Definition[] = [
  heroBlock,
  productGridBlock,
  imageWithTextBlock,
  richTextBlock,
  faqBlock,
  contactFormBlock,
  callToActionBlock,
]

const OWN_TYPES: ContentTypeDefinition[] = [
  pageType,
  productType,
  collectionType,
  categoryType,
  settingsType,
  menuType,
  postType,
  postCategoryType,
]

const types = new Map<string, ContentTypeDefinition>()
const blocks = new Map<string, Definition>()
const modelFacts = new Map<string, ModelFacts>()
const disabled = new Set<string>()
let blocksOfStore: readonly StoreBlock[] = []
let typesOfStore: readonly StoreType[] = []

/**
 * The plugin's own content types and then the store's. Which ones there are is
 * known when the plugin's service is created, so read it when it is needed, and
 * not when a file is loaded.
 */
export const contentTypes: ReadonlyMap<string, ContentTypeDefinition> = types

/** The plugin's own blocks and then the store's. Read it late too. */
export const blockTypes: ReadonlyMap<string, Definition> = blocks

const NO_BLOCKS: ReadonlyMap<string, Definition> = new Map()

/**
 * The blocks that an entry of the type can have. Those of a type that has none any
 * more are, in its entries, like blocks whose definition is gone.
 */
export const blockTypesOf = (type: string): ReadonlyMap<string, Definition> =>
  types.get(type)?.hasBlocks === false ? NO_BLOCKS : blocks

/** The store's own blocks, with their models. Read it late too. */
export const storeBlocksNow = (): readonly StoreBlock[] => blocksOfStore

/** The store's own content types, with their models. Read it late too. */
export const storeTypesNow = (): readonly StoreType[] => typesOfStore

/** Whether there is such a type, and its entries have addresses to link to. */
export const isAddressed = (type: string): boolean =>
  types.get(type)?.isAddressed ?? false

/** Whether no new block of the type can be added. Those on pages stay. */
export const isDisabled = (type: string): boolean => disabled.has(type)

/**
 * Puts these blocks and content types in place of the store's, and switches off
 * the blocks in `disabledBlocks`. All must have been checked.
 */
export function fillRegistry(
  storeBlocks: StoreBlock[],
  disabledBlocks: string[] = [],
  storeTypes: StoreType[] = []
): void {
  types.clear()
  blocks.clear()
  modelFacts.clear()
  disabled.clear()
  blocksOfStore = storeBlocks
  typesOfStore = storeTypes
  for (const type of disabledBlocks) {
    disabled.add(type)
  }
  for (const model of [
    ...Object.values(ownModels),
    ...[...storeTypes, ...storeBlocks].flatMap(({ models }) => models),
  ]) {
    modelFacts.set(model.name, factsOf(model))
  }
  for (const definition of [
    ...OWN_TYPES,
    ...storeTypes.map((type) => type.definition),
  ]) {
    types.set(definition.type, definition)
  }
  for (const definition of [
    ...OWN_BLOCKS,
    ...storeBlocks.map((block) => block.definition),
  ]) {
    blocks.set(definition.type, definition)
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
  return new Map(
    propertiesOf(model).flatMap(([name, parsed]): [string, Column][] =>
      "dataType" in parsed ? [[name, parsed as Column]] : []
    )
  )
}

/**
 * The names of a model's relations with a column of their own for the other row's
 * id, which has to be filled in. The other kinds have it in the other table.
 */
export function requiredRelationsOf(model: DmlEntity<any, any>): string[] {
  return propertiesOf(model).flatMap(([name, parsed]) =>
    "type" in parsed &&
    (parsed.type === "belongsTo" || parsed.type === "hasOneWithFK") &&
    "nullable" in parsed &&
    !parsed.nullable
      ? [name]
      : []
  )
}

function propertiesOf(
  model: DmlEntity<any, any>
): [name: string, parsed: object][] {
  const schema: Record<string, { parse(name: string): object }> =
    model.parse().schema
  return Object.entries(schema).map(([name, property]) => [
    name,
    property.parse(name),
  ])
}

fillRegistry([])
