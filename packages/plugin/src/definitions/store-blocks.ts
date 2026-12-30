import type { Logger, ModuleJoinerConfig } from "@medusajs/framework/types"
import {
  DmlEntity,
  isSharedConnectionSymbol,
} from "@medusajs/framework/utils"
import {
  blockColumns,
  itemColumns,
} from "../modules/storefront-studio/columns"
import * as ownModels from "../modules/storefront-studio/models"
import { malformed, parseName } from "../modules/storefront-studio/options"
import type { Definition } from "./define"
import type { FieldDefinition, FieldKind, ListDefinition } from "./fields"
import { isRecord } from "./is-record"
import {
  blockTypes,
  columnsOf,
  factsOf,
  fillRegistry,
  requiredRelationsOf,
  type StoreBlock,
} from "./registry"

type Model = DmlEntity<any, any>
type Fields = Definition["fields"]
type ListOfStore = ListDefinition<unknown>

const BLOCK_KEYS = [
  "type",
  "label",
  "description",
  "module",
  "model",
  "fields",
  "together",
]

/** Of a type or a field. */
const NAME = /^[a-z][a-z0-9_]*$/

/** Medusa's cache takes what is before the first underscore of an id for it. */
const PREFIX = /^[a-z][a-z0-9]*$/

/** The largest number that a column for whole numbers can hold. */
const MAX_INTEGER = 2 ** 31 - 1

/** The column that each kind of a field needs, as `model` names it. */
const COLUMNS: Record<
  Exclude<FieldKind, "list">,
  { column: string; canBeTranslatable: boolean }
> = {
  text: { column: "text", canBeTranslatable: true },
  textarea: { column: "text", canBeTranslatable: true },
  rich_text: { column: "text", canBeTranslatable: true },
  image: { column: "text", canBeTranslatable: true },
  link: { column: "text", canBeTranslatable: true },
  select: { column: "text", canBeTranslatable: false },
  collection: { column: "text", canBeTranslatable: false },
  products: { column: "array", canBeTranslatable: false },
  number: { column: "number", canBeTranslatable: false },
  boolean: { column: "boolean", canBeTranslatable: false },
}

/** Medusa adds these to every model and fills them in. */
const MEDUSA_COLUMNS = ["created_at", "updated_at", "deleted_at"]

/** The columns that the plugin fills in itself, by the helper that adds them. */
const BASE_COLUMNS = {
  blockColumns: columnsOf(new DmlEntity("block", blockColumns(""))),
  itemColumns: columnsOf(new DmlEntity("item", itemColumns(""))),
}

type Base = keyof typeof BASE_COLUMNS

/**
 * Checks the options `blocks` and `disabledBlocks`, and puts the store's blocks in
 * the registry, in place of those that were there. `modules` are those of the
 * store's Medusa config.
 */
export function registerStoreBlocks(
  option: unknown,
  modules: Record<string, unknown>,
  disabledOption?: unknown
): StoreBlock[] {
  // Without the blocks of an earlier start, which would be there twice.
  fillRegistry([])
  const blocks = parseStoreBlocks(option ?? [], modules)
  fillRegistry(blocks, parseDisabledBlocks(disabledOption ?? [], blocks))
  return blocks
}

/** An unknown one is refused: a misspelt block would not be switched off. */
function parseDisabledBlocks(option: unknown, blocks: StoreBlock[]): string[] {
  if (!Array.isArray(option)) {
    throw malformed(
      "disabledBlocks",
      'a list of the types of blocks, such as ["call_to_action"]'
    )
  }
  const types = [
    ...blockTypes.keys(),
    ...blocks.map(({ definition }) => definition.type),
  ]
  return option.map((type: unknown, index) => {
    if (typeof type !== "string" || !types.includes(type)) {
      throw malformed(
        `disabledBlocks[${index}]`,
        `the type of a block: ${types.join(", ")}`
      )
    }
    return type
  })
}

/**
 * Logs the names and the id prefixes of the blocks' models that a model of another
 * module has too. Medusa has one list of each for all modules, but fills it only
 * after it has created their services, when an error stops nothing any more.
 */
export function reportClashes(
  blocks: readonly StoreBlock[],
  configs: ModuleJoinerConfig[],
  logger: Pick<Logger, "error">
): void {
  for (const { definition, module, models } of blocks) {
    for (const model of models) {
      const { idPrefix } = factsOf(model)
      for (const { serviceName, alias, idPrefixToEntityName } of configs) {
        const names = [alias ?? []].flat().map(({ entity }) => entity)
        if (serviceName !== module && names.includes(model.name)) {
          logger.error(
            `The model "${model.name}" of the block "${definition.type}" has the name of a model in the module "${serviceName}", so Medusa mixes up their translations. Give it another name.`
          )
        }
        const other = new Map(Object.entries(idPrefixToEntityName ?? {})).get(
          idPrefix
        )
        const isItself = serviceName === module && other === model.name
        if (other !== undefined && !isItself) {
          logger.error(
            `The model "${model.name}" of the block "${definition.type}" has the id prefix "${idPrefix}" of the model "${other}" in the module "${serviceName}", so Medusa's cache mixes them up. Give it another prefix.`
          )
        }
      }
    }
  }
}

function parseStoreBlocks(
  option: unknown,
  modules: Record<string, unknown>
): StoreBlock[] {
  if (!Array.isArray(option)) {
    throw malformed("blocks", "a list of blocks, each made with defineBlock()")
  }
  const types = new Set<string>()
  // The name of the model that has each prefix, and the names themselves.
  const prefixes = new Map(
    Object.values(ownModels).map((model) => [
      factsOf(model).idPrefix,
      model.name,
    ])
  )
  const names = new Set(prefixes.values())

  /** Checks a model except for its fields, and takes its name and its prefix. */
  const parseModel = (model: unknown, path: string, base: Base): Model => {
    if (!DmlEntity.isDmlEntity(model)) {
      throw malformed(path, "a model that is made with model.define()")
    }
    const dml = model as Model
    checkBaseColumns(dml, path, base)
    const prefix = factsOf(dml).idPrefix
    if (!PREFIX.test(prefix)) {
      throw malformed(
        path,
        `a model with an id prefix of lower-case letters a–z and digits, such as ${base}("testi")`
      )
    }
    if (names.has(dml.name)) {
      throw malformed(
        path,
        `a model with a name that no other one has, but "${dml.name}" is there already`
      )
    }
    const other = prefixes.get(prefix)
    if (other !== undefined) {
      throw malformed(
        path,
        `a model with an id prefix that no other one has, but "${prefix}" is that of "${other}"`
      )
    }
    names.add(dml.name)
    prefixes.set(prefix, dml.name)
    return dml
  }

  return option.map((block: unknown, index): StoreBlock => {
    const path = `blocks[${index}]`
    if (!isRecord(block)) {
      throw malformed(path, "a block that is made with defineBlock()")
    }
    // A misspelt `together` would let a half-filled group go live.
    const unknown = Object.keys(block).find((key) => !BLOCK_KEYS.includes(key))
    if (unknown !== undefined) {
      throw malformed(
        `${path}.${unknown}`,
        `left out: a block has only ${BLOCK_KEYS.join(", ")}`
      )
    }
    const type = parseType(block.type, `${path}.type`)
    if (types.has(type)) {
      throw malformed(`${path}.type`, `there once, but "${type}" is repeated`)
    }
    types.add(type)
    const module = parseModule(block.module, `${path}.module`, modules)

    const model = parseModel(block.model, `${path}.model`, "blockColumns")
    const models = [model]
    const fields: Fields = {}
    const given = parseFields(block.fields, `${path}.fields`)
    for (const [name, field] of given) {
      const fieldPath = `${path}.fields.${name}`
      if (field.kind !== "list") {
        checkField(field, name, model, "blockColumns", fieldPath)
        fields[name] = field
        continue
      }
      checkFieldName(name, "blockColumns", fieldPath)
      const items = parseModel(field.model, `${fieldPath}.model`, "itemColumns")
      models.push(items)
      fields[name] = parseList(field, items, fieldPath)
    }
    checkConditions(fields, `${path}.fields`)
    checkOtherColumns(model, fields, "blockColumns", `${path}.model`)

    const together = parseTogether(block.together, fields, `${path}.together`)
    return {
      definition: {
        type,
        label: parseName(block.label, `${path}.label`, "what editors call it"),
        ...(block.description !== undefined && {
          description: parseName(
            block.description,
            `${path}.description`,
            "a sentence that says what the block is for, or left out"
          ),
        }),
        model: model.name,
        fields,
        ...(together && { together }),
      },
      module,
      models,
    }
  })
}

function parseType(value: unknown, path: string): string {
  if (typeof value !== "string" || !NAME.test(value)) {
    throw malformed(
      path,
      'a name of lower-case letters a–z, digits and underscores that starts with a letter, such as "testimonial"'
    )
  }
  // Also when it is switched off: stored pages would be read with other fields.
  if (blockTypes.has(value)) {
    throw malformed(
      path,
      `another one, because "${value}" is one of the plugin's own blocks`
    )
  }
  return value
}

/** The rows of a page are written in one transaction, on one connection. */
function parseModule(
  name: unknown,
  path: string,
  modules: Record<string, unknown>
): string {
  if (typeof name !== "string" || name === "") {
    throw malformed(path, 'the name of the module with its model, such as "blocks"')
  }
  const declared = Object.keys(modules).includes(name)
    ? modules[name]
    : undefined
  if (!declared || (isRecord(declared) && declared.disable)) {
    throw malformed(
      path,
      `one of the modules in the store's Medusa config, which has no "${name}"`
    )
  }
  const options = isRecord(declared) ? declared.options : undefined
  // Medusa adds the shared connection to the options of a module without its own,
  // and marks that.
  if (
    isRecord(options) &&
    ((options.database && !(isSharedConnectionSymbol in options)) ||
      options.manager)
  ) {
    throw malformed(
      path,
      `a module that uses the store's database, but "${name}" has one of its own in its options`
    )
  }
  return name
}

function parseFields(
  fields: unknown,
  path: string
): [string, FieldDefinition | ListOfStore][] {
  const entries = isRecord(fields) ? Object.entries(fields) : []
  if (entries.length === 0) {
    throw malformed(path, "an object with at least one field")
  }
  return entries.map(([name, field]) => {
    if (!isField(field)) {
      throw malformed(
        `${path}.${name}`,
        "made with one of the helpers of field, such as field.text()"
      )
    }
    if (field.label !== undefined) {
      parseName(
        field.label,
        `${path}.${name}.label`,
        "what editors call it, or left out"
      )
    }
    return [name, field]
  })
}

function isField(value: unknown): value is FieldDefinition | ListOfStore {
  return (
    isRecord(value) &&
    (value.kind === "list" ||
      (Object.keys(COLUMNS).includes(String(value.kind)) &&
        typeof value.parse === "function"))
  )
}

/** A list with the name of its model, whose columns are checked here. */
function parseList(
  list: ListOfStore,
  model: Model,
  path: string
): ListDefinition {
  parseName(
    list.itemLabel,
    `${path}.itemLabel`,
    'what editors call one item, such as "Member"'
  )
  const fields: ListDefinition["fields"] = {}
  for (const [name, field] of parseFields(list.fields, `${path}.fields`)) {
    const fieldPath = `${path}.fields.${name}`
    if (field.kind === "list") {
      throw malformed(fieldPath, "another kind: a list cannot have a list in it")
    }
    checkField(field, name, model, "itemColumns", fieldPath)
    fields[name] = field
  }
  checkConditions(fields, `${path}.fields`)
  checkOtherColumns(model, fields, "itemColumns", `${path}.model`)
  if (list.depthField !== undefined) {
    throw malformed(`${path}.depthField`, "left out: only a menu is a tree")
  }
  return { ...list, model: model.name, fields }
}

function checkFieldName(name: string, base: Base, path: string): void {
  if (!NAME.test(name)) {
    throw malformed(
      path,
      'a name of lower-case letters a–z, digits and underscores that starts with a letter, such as "button_label"'
    )
  }
  if (BASE_COLUMNS[base].has(name) || MEDUSA_COLUMNS.includes(name)) {
    throw malformed(
      path,
      `given another name, because every block or item has a "${name}" already`
    )
  }
  // `values[name]` would find it in a draft that does not have the field.
  if (name in Object.prototype) {
    throw malformed(
      path,
      `given another name, because every object in JavaScript has a "${name}"`
    )
  }
}

function checkField(
  field: FieldDefinition,
  name: string,
  model: Model,
  base: Base,
  path: string
): void {
  checkFieldName(name, base, path)
  if (field.nameOf !== undefined) {
    throw malformed(`${path}.nameOf`, "left out: only a menu's items have it")
  }
  const found = columnsOf(model).get(name)
  if (!found) {
    throw malformed(
      path,
      `a field with a column, but the model "${model.name}" has no "${name}"`
    )
  }
  const { column, canBeTranslatable } = COLUMNS[field.kind]
  if (found.dataType.name !== column || found.computed) {
    throw malformed(
      path,
      `a field that fits its column: one of the kind "${field.kind}" needs model.${column}() in the model "${model.name}"`
    )
  }
  if (found.dataType.options?.translatable && !canBeTranslatable) {
    throw malformed(
      path,
      `a field that fits its column: one of the kind "${field.kind}" cannot be translatable() in the model "${model.name}"`
    )
  }
  checkChoices(field, path)
}

/** What a `select` offers, and what a `number` can be. */
function checkChoices(
  { kind, options, range, empty }: FieldDefinition,
  path: string
): void {
  if (kind === "select") {
    const given: unknown[] = Array.isArray(options) ? options : []
    const values = given.flatMap((option) =>
      isRecord(option) && isText(option.value) && isText(option.label)
        ? [option.value]
        : []
    )
    if (
      given.length === 0 ||
      values.length !== given.length ||
      new Set(values).size !== given.length
    ) {
      throw malformed(
        `${path}.options`,
        "a list of at least one { value, label }, both filled in and each value there once"
      )
    }
  }
  if (kind === "number") {
    const { min, max } = range ?? { min: NaN, max: NaN }
    const isPossible =
      [min, max, empty].every(Number.isInteger) &&
      -MAX_INTEGER <= min &&
      min <= Number(empty) &&
      Number(empty) <= max &&
      max <= MAX_INTEGER
    if (!isPossible) {
      throw malformed(
        path,
        `a field with whole numbers of at most ${MAX_INTEGER} as min and max, and a default between them`
      )
    }
  }
}

/** Another value could never be chosen, and the field would never count. */
function checkConditions(fields: Fields, path: string): void {
  for (const [name, field] of Object.entries(fields)) {
    const condition = field.kind === "list" ? undefined : field.onlyWhen
    if (!condition) {
      continue
    }
    const other = Object.keys(fields).includes(condition.field)
      ? fields[condition.field]
      : undefined
    if (
      (other?.kind !== "select" && other?.kind !== "boolean") ||
      !("value" in other.parse(condition.value))
    ) {
      throw malformed(
        `${path}.${name}.onlyWhen`,
        "a select or a boolean beside the field, with a value that it can have"
      )
    }
  }
}

/** Nothing would fill in the others, so the database would refuse every publish. */
function checkOtherColumns(
  model: Model,
  fields: Fields,
  base: Base,
  path: string
): void {
  for (const [name, column] of columnsOf(model)) {
    const isFilled =
      BASE_COLUMNS[base].has(name) ||
      MEDUSA_COLUMNS.includes(name) ||
      (Object.keys(fields).includes(name) && fields[name].kind !== "list")
    if (
      !isFilled &&
      !column.nullable &&
      !column.computed &&
      column.defaultValue === undefined &&
      column.dataType.name !== "serial"
    ) {
      throw malformed(
        path,
        `a model that can be saved, but "${name}" has no field, is not nullable() and has no default()`
      )
    }
  }
  for (const name of requiredRelationsOf(model)) {
    throw malformed(
      path,
      `a model that can be saved, but nothing fills in the id of its relation "${name}", which is not nullable()`
    )
  }
}

function parseTogether(
  together: unknown,
  fields: Fields,
  path: string
): string[][] | undefined {
  if (together === undefined) {
    return undefined
  }
  const canBeEmpty = Object.entries(fields).flatMap(([name, { kind }]) =>
    ["list", "select", "number", "boolean"].includes(kind) ? [] : [name]
  )
  if (
    !Array.isArray(together) ||
    !together.every(
      (group) =>
        Array.isArray(group) &&
        new Set(group).size > 1 &&
        group.every((name) => canBeEmpty.includes(name))
    )
  ) {
    throw malformed(
      path,
      "a list of groups, each with the names of at least two fields that can be empty"
    )
  }
  return together
}

function checkBaseColumns(model: Model, path: string, base: Base): void {
  const columns = columnsOf(model)
  for (const [name, { dataType, nullable }] of BASE_COLUMNS[base]) {
    const column = columns.get(name)
    if (
      column?.dataType.name !== dataType.name ||
      column.nullable !== nullable
    ) {
      throw malformed(
        path,
        `a model with the columns of ${base}(), but its "${name}" is missing or another one`
      )
    }
  }
}

function isText(value: unknown): boolean {
  return typeof value === "string" && value.trim() !== ""
}
