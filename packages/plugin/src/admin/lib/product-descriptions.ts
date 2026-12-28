import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { useEffect, useRef, useState } from "react"
import { DESCRIBED_PRODUCTS, QUERY_KEY, type EntryInList } from "./entries"
import type { ListedProduct } from "./products"
import { sdk } from "./sdk"
import { isRefusal } from "./use-error-text"
import { usePageTitle } from "./use-page-title"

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

const PRODUCTS = "/admin/content/products"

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

/** How long a request may take, in milliseconds. */
const REQUEST_TIMEOUT = 60_000

/**
 * The product that the editor's description is of. The editor works without it: a
 * draft can be saved and published, whether or not its product could be loaded.
 */
export type EditedProduct = {
  /** Also the last one of a product that was deleted since. Missing when unknown. */
  name: string | undefined
  isFetching: boolean
  refetch: () => void
} & (
  | { state: "known"; product: DescribedProduct }
  | { state: "loading" | "gone" | "forbidden" | "failed"; product?: undefined }
)

/** `undefined` without an id, for an entry that describes no product. */
export function useEditedProduct(
  id: string | null | undefined
): EditedProduct | undefined {
  const pageTitle = usePageTitle()
  const { data, error, isPending, isFetching, refetch } = useQuery({
    queryKey: [QUERY_KEY, "described-product", id],
    queryFn: async () => {
      const { products } = await sdk.client.fetch<{
        products: DescribedProduct[]
      }>(PRODUCTS, {
        query: { id, limit: 1 },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT),
      })
      return products[0] ?? null
    },
    enabled: id != null,
    // Medusa's own screens change it, often in another tab.
    staleTime: 0,
    refetchOnWindowFocus: "always",
    retry: (count, error) => !isRefusal(error) && count < 1,
    networkMode: "always",
  })
  const hasProduct = id != null
  useEffect(() => {
    if (!hasProduct) {
      return
    }
    // TanStack Query only sees a tab that was hidden, not a window beside this one.
    const readAgain = () => void refetch({ cancelRefetch: false })
    window.addEventListener("focus", readAgain)
    return () => window.removeEventListener("focus", readAgain)
  }, [hasProduct, refetch])
  const lastName = useRef<string>(undefined)
  if (data) {
    lastName.current = pageTitle(data.title)
  }
  // TanStack Query forgets an error without data as soon as it tries again.
  const [lastError, setLastError] = useState(error)
  if (!isPending && lastError !== error) {
    setLastError(error)
  }
  if (id == null) {
    return undefined
  }

  const shared = {
    name: lastName.current,
    isFetching,
    refetch: () => void refetch(),
  }
  if (data) {
    return { ...shared, state: "known", product: data }
  }
  if (data === null) {
    return { ...shared, state: "gone" }
  }
  const failure = isPending ? lastError : error
  if (!failure) {
    return { ...shared, state: "loading" }
  }
  const isForbidden = isRefusal(failure) && failure.status === 403
  return { ...shared, state: isForbidden ? "forbidden" : "failed" }
}
