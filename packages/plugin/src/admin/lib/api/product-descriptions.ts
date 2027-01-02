import { keepPreviousData, useQuery } from "@tanstack/react-query"
import type { StoredDraft } from "../draft/draft-store"
import { DESCRIBED_PRODUCTS, QUERY_KEY, type EntryInList } from "./entries"
import type { ListedProduct } from "./products"
import { sdk } from "./sdk"

/** A product of Medusa, with a summary of its rich description. */
export type DescribedProduct = Pick<
  ListedProduct,
  "id" | "title" | "thumbnail" | "status"
> & {
  handle: string
  /** Medusa's own, which is plain text. */
  description: string | null
  /** `null` when the user may not see them, and never for all of them. */
  sales_channel_ids: string[] | null
  /** `null` when there is none yet. */
  entry: DescriptionInList | null
}

/** An entry for a record of Medusa, whose draft has what the record's page there shows. */
export type DescriptionInList = Omit<EntryInList, "draft"> & {
  draft: EntryInList["draft"] &
    Pick<StoredDraft, "saved_by"> & {
      /** The rich text as it is stored, in the original. */
      fields: { description?: string }
      /** Of each block, in order. */
      block_types: string[]
    }
}

/** What the list can be filtered by. `none` is for a product without one. */
export const descriptionStatuses = [
  "none",
  "draft",
  "published",
  "changed",
  "scheduled",
  "schedule_failed",
] as const

export const PRODUCTS = "/admin/content/products"

/** While another page or other filters load, `data` is the list before them. */
export const useDescribedProducts = (query: {
  offset: number
  limit: number
}) =>
  useQuery({
    queryKey: [QUERY_KEY, DESCRIBED_PRODUCTS, query],
    queryFn: () =>
      sdk.client.fetch<{ products: DescribedProduct[]; count: number }>(
        PRODUCTS,
        { query }
      ),
    placeholderData: keepPreviousData,
    // Medusa's own screens change products without telling this query.
    staleTime: 0,
  })
