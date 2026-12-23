import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { sdk } from "./sdk"

/** The parts of a listed entry that the screens use. */
export type ListedEntry = {
  id: string
  status: "draft" | "published" | "changed"
  draft: {
    title: string
    slug: string
    saved_at: string
    /** `null` for all sales channels. */
    sales_channel_ids: string[] | null
  }
}

type EntryList = { entries: ListedEntry[]; count: number }

/**
 * While another page or other filters load, `data` is the list before them. An
 * answer belongs to its query, so a late one never replaces a newer list.
 */
export const useEntries = (
  query: { type: string; offset: number; limit: number },
  { enabled }: { enabled: boolean }
) =>
  useQuery({
    queryKey: ["storefront-studio", "entries", query],
    queryFn: () =>
      sdk.client.fetch<EntryList>("/admin/content/entries", { query }),
    placeholderData: keepPreviousData,
    enabled,
  })
