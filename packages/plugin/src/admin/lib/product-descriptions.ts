import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { QUERY_KEY, type EntryInList } from "./entries"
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
  entry: EntryInList | null
}

/** What the list can be filtered by. `none` is for a product without one. */
export const descriptionStatuses = [
  "none",
  "draft",
  "published",
  "changed",
] as const

/** While another page or other filters load, `data` is the list before them. */
export const useDescribedProducts = (query: {
  offset: number
  limit: number
}) =>
  useQuery({
    queryKey: [QUERY_KEY, "described-products", query],
    queryFn: () =>
      sdk.client.fetch<{ products: DescribedProduct[]; count: number }>(
        "/admin/content/products",
        { query }
      ),
    placeholderData: keepPreviousData,
    // Medusa's own screens change products without telling this query.
    staleTime: 0,
  })
