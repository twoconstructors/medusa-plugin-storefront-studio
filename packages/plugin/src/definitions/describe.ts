import {
  labelOf,
  type ContentTypeDefinition,
  type Definition,
} from "./define"
import type {
  FieldCondition,
  FieldDefinition,
  FieldKind,
  SelectOption,
} from "./fields"
import { isDisabled, isTranslatable } from "./registry"

export type FieldDescription = {
  name: string
  kind: FieldKind
  label: string
  /** Only where the definition has one: what the field is for. */
  description?: string
  required: boolean
  /** `false` for a list: its items have translations of their own. */
  translatable: boolean
  /** Only of a `select`. A new block has the first one. */
  options?: readonly SelectOption[]
  /** Only of a `number`, which is a whole one. A new block has the `default`. */
  min?: number
  max?: number
  default?: number
  /** Only of a field that counts just while another one has this value. */
  only_when?: FieldCondition
  /** Only of a `text` that can be left empty beside a link with a target. */
  name_of?: string
  /** Only of an `entries`: the content type of the entries that it names. */
  entry_type?: string
  /** Only of a `date` that a publish fills in when it is empty. */
  publish_day?: true
  /** Only of a `list`: what to call one of its items. */
  item_label?: string
  /** Only of a `list` that is a tree: the item's field with its depth. */
  depth_field?: string
  /** Only of a `list`: the fields of each of its items. */
  fields?: FieldDescription[]
}

/** What a form is built from. It has no models and no functions. */
export type DefinitionDescription = {
  type: string
  label: string
  description: string | null
  /** In the order of the definition. */
  fields: FieldDescription[]
  /** Groups of fields that are all filled in or all empty when published. */
  together: string[][]
  /**
   * Only of a content type: whether its entries have a title, an address and sales
   * channels of their own.
   */
  is_addressed?: boolean
  /**
   * Only of a content type: whether its entries have a title that is a name for
   * editors, although they are not addressed.
   */
  is_named?: boolean
  /** Only of a content type: whether its entries are made of blocks. */
  has_blocks?: boolean
  /**
   * Only of a content type: what editors call several entries. `null` for the
   * plugin's own types, for which its screens have words.
   */
  plural?: string | null
  /**
   * Only of a content type: where visitors find an entry, with `:slug` for its
   * address. `null` for a page, whose path `GET /admin/content/storefronts` has,
   * and for a type without addresses.
   */
  path?: string | null
}

export type BlockDescription = DefinitionDescription & {
  /** Without it, no new block of the type can be added. Those on pages stay. */
  is_enabled: boolean
}

/** The form of a block's definition that the admin API returns. */
export const describeBlock = (definition: Definition): BlockDescription => ({
  ...describeDefinition(definition),
  is_enabled: !isDisabled(definition.type),
})

/** The form of a content type's definition that the admin API returns. */
export const describeContentType = (
  definition: ContentTypeDefinition,
  /** Of the option, for the plugin's own types. */
  paths: Record<string, string> = {}
): DefinitionDescription => ({
  ...describeDefinition(definition),
  is_addressed: definition.isAddressed,
  is_named: definition.isNamed ?? false,
  has_blocks: definition.hasBlocks,
  plural: definition.ofStore?.plural ?? null,
  path:
    definition.ofStore?.path ??
    (definition.isAddressed && definition.type !== "page"
      ? (paths[definition.type] ?? null)
      : null),
})

/** What both have. */
export function describeDefinition(
  definition: Definition
): DefinitionDescription {
  return {
    type: definition.type,
    label: definition.label,
    description: definition.description ?? null,
    fields: describeFields(definition),
    together: definition.together ?? [],
  }
}

function describeFields(
  definition: Pick<Definition, "model" | "fields">
): FieldDescription[] {
  return Object.entries(definition.fields).map(([name, field]) => ({
    name,
    kind: field.kind,
    label: labelOf(definition, name),
    required: field.required,
    translatable: isTranslatable(definition.model, name),
    ...(field.kind === "list"
      ? {
          item_label: field.itemLabel,
          ...(field.depthField && { depth_field: field.depthField }),
          fields: describeFields(field),
        }
      : describeValue(field)),
  }))
}

/** The keys that only some kinds of a field have. */
const describeValue = ({
  description,
  options,
  range,
  empty,
  onlyWhen,
  nameOf,
  entryType,
  isPublishDay,
}: FieldDefinition): Partial<FieldDescription> => ({
  ...(description && { description }),
  ...(options && { options }),
  ...(range && { ...range, default: Number(empty) }),
  ...(onlyWhen && { only_when: onlyWhen }),
  ...(nameOf && { name_of: nameOf }),
  ...(entryType && { entry_type: entryType }),
  ...(isPublishDay && { publish_day: true }),
})
