// Without Medusa's framework, because the admin uses this too.
import type { BlockValues, DraftItem } from "./content"
import { mapItems } from "./items"
import type {
  EntryTranslation,
  TranslatedFields,
  Translations,
} from "./translations"

type Texts = {
  fields: BlockValues
  translations?: Translations<EntryTranslation>
  blocks: {
    id?: string
    fields: BlockValues
    translations?: Translations<TranslatedFields>
  }[]
}

/**
 * The same content without `replaces`, for a draft that was published, a copy and
 * a restored version: each was a decision about what was in Medusa at that time.
 */
export function withoutReplaces<Content extends Texts>(
  content: Content
): Content {
  return dropReplaces(content, () => true)
}

/**
 * The same only for each `replaces` that `published` has for the same text too: a
 * publish of older content has used those up.
 */
export function withoutUsedReplaces<Content extends Texts>(
  content: Content,
  published: Texts
): Content {
  const used = new Set<string>()
  dropReplaces(published, (key) => {
    used.add(key)
    return false
  })
  return dropReplaces(content, (key) => used.has(key))
}

/** `isDropped` gets a key that stands for the text and what it replaces. */
function dropReplaces<Content extends Texts>(
  content: Content,
  isDropped: (key: string) => boolean
): Content {
  const inFields = (
    owner: string | undefined,
    locale: string,
    fields: TranslatedFields
  ): TranslatedFields =>
    Object.fromEntries(
      Object.entries(fields).flatMap(([name, text]) => {
        const { value, original, replaces } = text
        if (
          replaces !== undefined &&
          !isDropped(JSON.stringify([owner, locale, name, replaces]))
        ) {
          return [[name, text]]
        }
        return value === "" ? [] : [[name, { value, original }]]
      })
    )
  const inItem = (item: DraftItem): DraftItem => ({
    ...item,
    translations: mapValues(item.translations, (fields, locale) =>
      inFields(item.id, locale, fields)
    ),
  })
  return {
    ...mapItems(content, inItem),
    // Content from before there were translations stays as it is.
    ...(content.translations && {
      translations: mapValues(
        content.translations,
        ({ title, ...rest }, locale) => ({
          ...rest,
          // Not under the name of a field, which can be `title` too.
          ...inFields("title", locale, title ? { title } : {}),
          fields: inFields("fields", locale, rest.fields),
        })
      ),
    }),
    blocks: content.blocks.map((block) => ({
      ...mapItems(block, inItem),
      ...(block.translations && {
        translations: mapValues(block.translations, (fields, locale) =>
          inFields(block.id, locale, fields)
        ),
      }),
    })),
  }
}

function mapValues<From, To>(
  values: Record<string, From>,
  map: (value: From, key: string) => To
): Record<string, To> {
  return Object.fromEntries(
    Object.entries(values).map(([key, value]) => [key, map(value, key)])
  )
}
