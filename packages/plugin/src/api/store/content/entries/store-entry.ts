import { MedusaError } from "@medusajs/framework/utils"
import {
  blockTypes,
  contentTypes,
  ORIGINAL,
  toStoreFields,
  type Definition,
  type StoreFieldValue,
} from "../../../../definitions"
import type { LiveEntry } from "../../../../modules/storefront-studio/live"

type StoreFields = Record<string, StoreFieldValue>

export type StoreBlock = { id: string; type: string; fields: StoreFields }

/** An entry as a list has it. A single one has its `blocks` as well. */
export type StoreEntry = {
  id: string
  type: string
  title: string
  slug: string
  published_at: string
  is_homepage: boolean
  fields: StoreFields
}

export function toStoreEntry(type: Definition, entry: LiveEntry): StoreEntry {
  const { id, title, slug, published_at, is_homepage, rows } = entry
  return {
    id,
    type: type.type,
    title,
    slug,
    published_at,
    is_homepage,
    fields: toStoreFields(type, rows[type.model]?.[0] ?? {}),
  }
}

/**
 * The blocks in their order on the page. One that is limited to languages
 * without the original is left out, because only the original is served.
 */
export function toStoreBlocks({ rows }: LiveEntry): StoreBlock[] {
  return [...blockTypes.values()]
    .flatMap((definition) =>
      (rows[definition.model] ?? [])
        .filter(
          ({ locales }) =>
            locales === null ||
            (Array.isArray(locales) && locales.includes(ORIGINAL))
        )
        .map((row) => ({
          rank: Number(row.rank),
          block: {
            id: String(row.id),
            type: definition.type,
            fields: toStoreFields(definition, row),
          },
        }))
    )
    .sort((a, b) => a.rank - b.rank)
    .map(({ block }) => block)
}

export function contentTypeOf(type: string): Definition {
  const definition = contentTypes.get(type)
  if (!definition) {
    throw notLive()
  }
  return definition
}

/** One answer for all cases, so that nobody can tell that a draft exists. */
export function notLive(): MedusaError {
  return new MedusaError(
    MedusaError.Types.NOT_FOUND,
    "There is no published content at this address."
  )
}
