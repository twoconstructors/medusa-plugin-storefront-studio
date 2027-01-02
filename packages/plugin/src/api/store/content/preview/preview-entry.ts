import type { MedusaStoreRequest } from "@medusajs/framework/http"
import { Modules, toSnakeCase } from "@medusajs/framework/utils"
import {
  blockTypes,
  blockTypesOf,
  itemsIn,
  listNamed,
  pickRecordIds,
  type Definition,
  type DraftContent,
  type TranslatedFields,
} from "../../../../definitions"
import type { PreviewVersion } from "../../../../modules/storefront-studio/domain/entries"
import { toLiveRows } from "../../../../modules/storefront-studio/domain/live"
import { StorefrontStudioEntry } from "../../../../modules/storefront-studio/models"
import type { StoreLanguages } from "../../../utils/store-languages"
import {
  contentTypeOf,
  withBlocks,
  type WholeStoreEntry,
} from "../entries/store-entry"

/** Stands for the id of the row with the type's own fields. Never returned. */
const TYPE_ROW_ID = "type_row"

/**
 * A version as the Store API would return it if it were live, with its own
 * translations in place of Medusa's. A language that is off for the entry is
 * shown: its editor needs to see it. A field that is switched off in Medusa's
 * settings is in the original, as it is on the live page. Images have no draft, so
 * they are as visitors see them, and so is where a link leads.
 */
export async function toPreviewEntry(
  scope: MedusaStoreRequest["scope"],
  version: PreviewVersion,
  languages: StoreLanguages,
  channelIds: string[]
): Promise<WholeStoreEntry<string | null>> {
  const { id, type, published_at, is_homepage, content } = version
  const { locale } = languages
  const { title, slug, translations } = content
  // An old version can have a block of a type that is gone.
  const blocks = content.blocks.filter((block) =>
    blockTypesOf(type).has(block.type)
  )
  const definition = contentTypeOf(type)
  const typeModel = definition.model
  const rows = toLiveRows(
    { id, type },
    { ...content, blocks },
    { [typeModel]: [{ id: TYPE_ROW_ID }] }
  )
  const texts = new Map<string, Record<string, unknown>>()
  if (locale !== null) {
    const switchedOn = await scope
      .resolve(Modules.TRANSLATION)
      .getTranslatableFields()
    const add = (rowId: string, model: string, fields?: TranslatedFields) =>
      texts.set(rowId, valuesOf(fields, switchedOn[toSnakeCase(model)]))
    /** The items in the lists of the entry or of a block. */
    const addItems = (
      owner: Pick<DraftContent, "fields">,
      ownerType: Definition
    ) => {
      for (const { list, item } of itemsIn(owner, "")) {
        const field = listNamed(ownerType, list)
        if (field) {
          add(String(item.id), field.model, item.translations[locale])
        }
      }
    }

    const { title: translatedTitle, fields } = translations[locale] ?? {}
    add(
      id,
      StorefrontStudioEntry.name,
      translatedTitle && { title: translatedTitle }
    )
    add(TYPE_ROW_ID, typeModel, fields)
    addItems(content, definition)
    for (const block of blocks) {
      const blockType = blockTypes.get(block.type)!
      add(String(block.id), blockType.model, block.translations[locale])
      addItems(block, blockType)
    }
  }
  return await withBlocks(
    scope,
    {
      id,
      type,
      ...pickRecordIds(version),
      title,
      slug,
      published_at,
      is_homepage,
      locale,
      rows,
    },
    languages,
    texts,
    channelIds
  )
}

function valuesOf(
  fields: TranslatedFields = {},
  switchedOn: string[] = []
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(fields).flatMap(([name, { value }]) =>
      switchedOn.includes(name) ? [[name, value]] : []
    )
  )
}
