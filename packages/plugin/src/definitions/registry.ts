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
import { productType } from "./content-types/product"
import { settingsType } from "./content-types/settings"
import type { ContentTypeDefinition, Definition } from "./define"

/** A block that a store defines, with the models that its definition names. */
export type StoreBlock = {
  definition: Definition
  /** The name of the store's module that has the models. */
  module: string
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
  contactFormBlock,
  callToActionBlock,
]

const types = new Map<string, Definition>()
const modelFacts = new Map<string, ModelFacts>()
const disabled = new Set<string>()
let ofStore: readonly StoreBlock[] = []

export const contentTypes: ReadonlyMap<string, ContentTypeDefinition> = new Map(
  [
    pageType,
    productType,
    collectionType,
    categoryType,
    settingsType,
    menuType,
  ].map((definition) => [definition.type, definition])
)

/**
 * The plugin's own blocks and then the store's. Which ones there are is known
 * when the plugin's service is created, so read it when it is needed, and not
 * when a file is loaded.
 */
export const blockTypes: ReadonlyMap<string, Definition> = types

/** The store's own blocks, with their models. As for `blockTypes`, read it late. */
export const storeBlocksNow = (): readonly StoreBlock[] => ofStore

/** Whether no new block of the type can be added. Those on pages stay. */
export const isDisabled = (type: string): boolean => disabled.has(type)

/**
 * Puts these blocks in place of the store's, and switches off the types in
 * `disabledTypes`. Both must have been checked.
 */
export function fillRegistry(
  storeBlocks: StoreBlock[],
  disabledTypes: string[] = []
): void {
  types.clear()
  modelFacts.clear()
  disabled.clear()
  ofStore = storeBlocks
  for (const type of disabledTypes) {
    disabled.add(type)
  }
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
