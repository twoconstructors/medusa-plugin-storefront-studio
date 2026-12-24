import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import type {
  ContentError,
  DefinitionDescription,
  DraftContent,
} from "../../definitions"
import { emptyContent, type DefinitionGroup } from "./definitions"
import type { SendDraft, StoredDraft } from "./draft-store"
import { DetailedError, postWithDetails, sdk } from "./sdk"

/** The parts of a listed entry that the screens use. */
export type ListedEntry = {
  id: string
  status: "draft" | "published" | "changed"
  /** What visitors see. `null` when the entry is not live. */
  live: { title: string; slug: string } | null
  /** Where the entry is in use. A `null` channel is the default. */
  placements: { id: string; role: string; sales_channel_id: string | null }[]
  draft: {
    title: string
    slug: string
    saved_at: string
    /** `null` for all sales channels. */
    sales_channel_ids: string[] | null
  }
}

export type EntryList = { entries: ListedEntry[]; count: number }

/** Begins the key of every query of ours. */
export const QUERY_KEY = "storefront-studio"

export const ENTRIES = "/admin/content/entries"

/**
 * While another page or other filters load, `data` is the list before them. An
 * answer belongs to its query, so a late one never replaces a newer list.
 */
export const useEntries = (
  query: { type: string; offset: number; limit: number },
  { enabled }: { enabled: boolean }
) =>
  useQuery({
    queryKey: [QUERY_KEY, "entries", query],
    queryFn: () => sdk.client.fetch<EntryList>(ENTRIES, { query }),
    placeholderData: keepPreviousData,
    enabled,
  })

/** An entry with its whole draft. */
export type Entry = Omit<ListedEntry, "draft"> & {
  draft: ListedEntry["draft"] & StoredDraft
}

/** What an editor starts from. */
export type OpenedEntry = {
  definition: DefinitionDescription
  /** The blocks that there are, in the order in which they are offered. */
  blockTypes: DefinitionDescription[]
  empty: DraftContent
  /** Missing for a new one. */
  entry: Entry | undefined
  /** Whether it is live, or ever was. */
  wasPublished: boolean
}

/** An entry to edit, or without an id a new one of the type. */
export const useOpenedEntry = (type: string, id: string | undefined) =>
  useQuery({
    queryKey: [QUERY_KEY, "opened-entry", type, id],
    queryFn: async (): Promise<OpenedEntry> => {
      const [{ content_types, block_types }, opened] = await Promise.all([
        sdk.client.fetch<Record<DefinitionGroup, DefinitionDescription[]>>(
          "/admin/content/definitions"
        ),
        id === undefined ? undefined : loadEntry(id),
      ])
      const definition = content_types.find(
        (definition) => definition.type === type
      )
      if (!definition) {
        throw new Error(`There is no content type "${type}".`)
      }
      return {
        definition,
        blockTypes: block_types,
        empty: emptyContent(definition),
        entry: opened?.entry,
        wasPublished: opened?.wasPublished ?? false,
      }
    },
    // The editor goes on from the answers to its saves, so what is loaded once
    // is never loaded again under it, nor kept for the next time.
    staleTime: Infinity,
    gcTime: 0,
    refetchOnReconnect: false,
    // Without a connection, an error now and not a wait until there is one.
    networkMode: "always",
  })

async function loadEntry(id: string) {
  const path = `${ENTRIES}/${encodeURIComponent(id)}`
  const [{ entry }, { count }] = await Promise.all([
    sdk.client.fetch<{ entry: Entry }>(path),
    sdk.client.fetch<{ count: number }>(`${path}/versions`, {
      query: { limit: 1 },
    }),
  ])
  return { entry, wasPublished: count > 0 }
}

/** Creates an entry of the type, or saves the draft of the one that is given. */
export const sendDraft =
  (type: string): SendDraft<Entry> =>
  async (content, entry) => {
    try {
      return await (entry
        ? postWithDetails<{ entry: Entry }>(
            `${ENTRIES}/${encodeURIComponent(entry.id)}`,
            { revision: entry.draft.revision, ...content }
          )
        : postWithDetails<{ entry: Entry }>(ENTRIES, { type, ...content }))
    } catch (error) {
      const errors =
        error instanceof DetailedError && error.code === "invalid_content"
          ? (error.details.errors as ContentError[])
          : []
      if (errors.length > 0) {
        return { errors }
      }
      throw error
    }
  }

/** Loads the lists of entries again. */
export const useRefreshLists = () => {
  const client = useQueryClient()
  return () => client.invalidateQueries({ queryKey: [QUERY_KEY, "entries"] })
}

/** Loads again what the screen shows, and is done when that is there. */
export const useRefresh = () => {
  const client = useQueryClient()
  return () => client.invalidateQueries({ queryKey: [QUERY_KEY] })
}

export const duplicateEntry = (id: string) =>
  sdk.client.fetch<{ entry: ListedEntry }>(`${ENTRIES}/${id}/duplicate`, {
    method: "POST",
  })

export const unpublishEntry = (id: string) =>
  sdk.client.fetch(`${ENTRIES}/${id}/unpublish`, { method: "POST" })

export const deleteEntry = (id: string) =>
  sdk.client.fetch(`${ENTRIES}/${id}`, { method: "DELETE" })
