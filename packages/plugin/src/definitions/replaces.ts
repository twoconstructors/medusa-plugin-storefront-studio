// Without Medusa's framework, because the admin uses this too.
import type { BlockValues, DraftItem } from "./content"
import { mapItems } from "./items"
import type {
  EntryTranslation,
  TranslatedFields,
  Translations,
} from "./translations"

/**
 * The same content without `replaces`, for a draft that was published, a copy and
 * a restored version: each was a decision about what was in Medusa at that time.
 */
export function withoutReplaces<
  Content extends {
    fields: BlockValues
    translations?: Translations<EntryTranslation>
    blocks: {
      fields: BlockValues
      translations?: Translations<TranslatedFields>
    }[]
  },
>(content: Content): Content {
  return {
    ...mapItems(content, withoutReplacesOf),
    // Content from before there were translations stays as it is.
    ...(content.translations && {
      translations: mapValues(content.translations, ({ title, ...rest }) => ({
        ...rest,
        ...withoutReplacesIn(title ? { title } : {}),
        fields: withoutReplacesIn(rest.fields),
      })),
    }),
    blocks: content.blocks.map((block) => ({
      ...mapItems(block, withoutReplacesOf),
      ...(block.translations && {
        translations: mapValues(block.translations, withoutReplacesIn),
      }),
    })),
  }
}

const withoutReplacesOf = (item: DraftItem): DraftItem => ({
  ...item,
  translations: mapValues(item.translations, withoutReplacesIn),
})

function withoutReplacesIn(fields: TranslatedFields): TranslatedFields {
  return Object.fromEntries(
    Object.entries(fields).flatMap(([name, { value, original }]) =>
      value === "" ? [] : [[name, { value, original }]]
    )
  )
}

function mapValues<From, To>(
  values: Record<string, From>,
  map: (value: From) => To
): Record<string, To> {
  return Object.fromEntries(
    Object.entries(values).map(([key, value]) => [key, map(value)])
  )
}
