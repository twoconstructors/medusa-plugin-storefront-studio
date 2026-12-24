import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import { sdk } from "./sdk"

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
