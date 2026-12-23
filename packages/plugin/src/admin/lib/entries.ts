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

/** While another page of the list loads, `data` is the page before it. */
export const useEntries = (query: {
  type: string
  offset: number
  limit: number
}) =>
  useQuery({
    queryKey: ["storefront-studio", "entries", query],
    queryFn: () =>
      sdk.client.fetch<EntryList>("/admin/content/entries", { query }),
    placeholderData: keepPreviousData,
  })
