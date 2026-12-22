import { MedusaError } from "@medusajs/framework/utils"
import {
  blockTypes,
  contentTypes,
  type Definition,
  type DraftContent,
} from "../../definitions"

/** A row of a type's or a block's table. One without an id gets a new one. */
export type LiveRow = { id?: string } & Record<string, unknown>

/** Rows by the name of their model. */
export type LiveRows = Record<string, LiveRow[]>

/** What visitors see of an entry: columns of its own row, and its other rows. */
export type LiveState = {
  title: string
  slug: string | null
  published_at: Date | string | null
  rows: LiveRows
}

/** An entry that is live. In a list, `rows` has only its type's own fields. */
export type LiveEntry = {
  id: string
  type: string
  title: string
  slug: string
  published_at: string
  rows: LiveRows
}

/** What a publish or an unpublish replaced, so that it can be undone. */
export type PreviousLive = {
  entry_id: string
  /** The `updated_at` of the entry's row, which every later change moves. */
  changed_at: Date | string
  /** The version that a publish added. */
  version_id: string | null
  live: LiveState
}

export const NOT_LIVE: LiveState = {
  title: "",
  slug: null,
  published_at: null,
  rows: {},
}

/** The names of the models that hold the live fields of a type or a block. */
export const liveModels = [
  ...new Set(
    [...contentTypes.values(), ...blockTypes.values()].map(({ model }) => model)
  ),
]

/**
 * The live rows of checked content. A block has the id that its draft has, and
 * the row of the type's own fields keeps its id while the entry is live.
 */
export function toLiveRows(
  entry: { id: string; type: string },
  content: DraftContent,
  current: LiveRows
): LiveRows {
  const typeModel = modelOf(contentTypes, entry.type)
  const rows: LiveRows = {
    [typeModel]: [
      {
        ...content.fields,
        id: current[typeModel]?.[0]?.id,
        entry_id: entry.id,
      },
    ],
  }
  content.blocks.forEach(({ id, type, locales, fields }, rank) => {
    const model = modelOf(blockTypes, type)
    rows[model] ??= []
    rows[model].push({ ...fields, id, entry_id: entry.id, rank, locales })
  })
  return rows
}

/** `undefined` for an entry that is not live. */
export function toLiveEntry(
  entry: Omit<LiveState, "rows"> & { id: string; type: string },
  rows: LiveRows
): LiveEntry | undefined {
  const { id, type, title, slug, published_at } = entry
  return slug === null || published_at === null
    ? undefined
    : {
        id,
        type,
        title,
        slug,
        published_at: new Date(published_at).toISOString(),
        rows,
      }
}

function modelOf(
  definitions: ReadonlyMap<string, Definition>,
  type: string
): string {
  const definition = definitions.get(type)
  if (!definition) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      `The type "${type}" has no definition.`
    )
  }
  return definition.model
}
