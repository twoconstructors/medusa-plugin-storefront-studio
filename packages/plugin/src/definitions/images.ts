import type { StoredContent } from "./content"
import { listNamed, type Definition } from "./define"
import { itemsIn } from "./items"
import { blockTypes, contentTypes } from "./registry"
import type { TranslatedFields, Translations } from "./translations"

/** A place in content that names an image. */
export type ImageReference = {
  /** The image's id. There may be no such image. */
  id: string
  /** Leads to the field, as the path of an error does. */
  path: string
  /** `null` for the original. */
  locale: string | null
}

type WithFields = Pick<Definition, "fields">

/**
 * Every place in the content of a type that names an image, found through the
 * definitions. What a translation was made from, and what it may overwrite in
 * Medusa, names none: nobody will see those.
 */
export function imageReferences(
  type: string,
  { fields, translations = {}, blocks }: StoredContent
): ImageReference[] {
  const found: ImageReference[] = []
  const add = (
    definition: WithFields | undefined,
    path: string,
    locale: string | null,
    valueOf: (name: string) => unknown
  ) => {
    for (const [name, { kind }] of Object.entries(definition?.fields ?? {})) {
      const id = kind === "image" ? valueOf(name) : ""
      if (typeof id === "string" && id !== "") {
        found.push({ id, path: `${path}.${name}`, locale })
      }
    }
  }
  /** Of a block, or of an item of a list. */
  const addAll = (
    definition: WithFields | undefined,
    path: string,
    values: Record<string, unknown>,
    translated: Translations<TranslatedFields> = {}
  ) => {
    add(definition, `${path}.fields`, null, (name) => values[name])
    for (const [locale, texts] of Object.entries(translated)) {
      add(
        definition,
        `${path}.translations.${locale}`,
        locale,
        (name) => texts[name]?.value
      )
    }
  }
  const addItems = (
    definition: WithFields | undefined,
    owner: Pick<StoredContent, "fields">,
    ownerPath: string
  ) => {
    for (const { list, item, path } of itemsIn(owner, ownerPath)) {
      addAll(listNamed(definition, list), path, item.fields, item.translations)
    }
  }

  const definition = contentTypes.get(type)
  add(definition, "fields", null, (name) => fields[name])
  for (const [locale, own] of Object.entries(translations)) {
    add(
      definition,
      `translations.${locale}.fields`,
      locale,
      (name) => own.fields[name]?.value
    )
  }
  addItems(definition, { fields }, "")
  blocks.forEach((block, index) => {
    // A version can have a block of a type that there is no longer.
    const blockType = blockTypes.get(block.type)
    const blockPath = `blocks.${block.id ?? index}`
    addAll(blockType, blockPath, block.fields, block.translations)
    addItems(blockType, block, blockPath)
  })
  return found
}
