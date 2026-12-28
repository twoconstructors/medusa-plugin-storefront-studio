import {
  keepPreviousData,
  skipToken,
  useQuery,
  type UseQueryResult,
} from "@tanstack/react-query"
import { useEffect, useRef, useState } from "react"
import type { StoredDraft } from "./draft-store"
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
  entry: DescriptionInList | null
}

/** A description in a list, whose draft has what the product's page in Medusa shows. */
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

/** One product, as the list has it. `null` when there is none with the id. */
async function readProduct(id: string): Promise<DescribedProduct | null> {
  const { products } = await sdk.client.fetch<{ products: DescribedProduct[] }>(
    PRODUCTS,
    { query: { id, limit: 1 }, signal: AbortSignal.timeout(REQUEST_TIMEOUT) }
  )
  return products[0] ?? null
}

/** For a product that is shown while others change it, often in another tab. */
const ALWAYS_NEW = {
  staleTime: 0,
  refetchOnWindowFocus: "always",
  retry: (count: number, error: Error) => !isRefusal(error) && count < 1,
  networkMode: "always",
} as const

type Refetch = UseQueryResult["refetch"]

/** TanStack Query only sees a tab that was hidden, not a window beside this one. */
function useReadOnFocus(refetch: Refetch, isEnabled: boolean) {
  useEffect(() => {
    if (!isEnabled) {
      return
    }
    const readAgain = () => void refetch({ cancelRefetch: false })
    window.addEventListener("focus", readAgain)
    return () => window.removeEventListener("focus", readAgain)
  }, [isEnabled, refetch])
}

/** TanStack Query forgets an error without data as soon as it tries again. */
function useLastError({
  error,
  isPending,
}: Pick<UseQueryResult, "error" | "isPending">): Error | null {
  const [last, setLast] = useState(error)
  if (!isPending && last !== error) {
    setLast(error)
  }
  return isPending ? last : error
}

let visits = 0

/** The product and its description, for Medusa's own page of the product. */
export function useProductOnItsPage(id: string) {
  // Never what it was before the editor, which leads back to that page. A request
  // from then can still be on its way, and would be taken for the one of now.
  const [visit] = useState(() => visits++)
  const query = useQuery({
    ...ALWAYS_NEW,
    // Among the lists, which are loaded again when a first draft is stored.
    queryKey: [QUERY_KEY, DESCRIBED_PRODUCTS, "one", id, visit],
    queryFn: () => readProduct(id),
    gcTime: 0,
  })
  const { data, isFetching, refetch } = query
  useReadOnFocus(refetch, true)
  const error = useLastError(query)
  return { product: data, error, isFetching, refetch: () => void refetch() }
}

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
  const query = useQuery({
    ...ALWAYS_NEW,
    queryKey: [QUERY_KEY, "described-product", id],
    queryFn: id == null ? skipToken : () => readProduct(id),
  })
  const { data, isFetching, refetch } = query
  useReadOnFocus(refetch, id != null)
  const lastName = useRef<string>(undefined)
  if (data) {
    lastName.current = pageTitle(data.title)
  }
  const failure = useLastError(query)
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
  if (!failure) {
    return { ...shared, state: "loading" }
  }
  const isForbidden = isRefusal(failure) && failure.status === 403
  return { ...shared, state: isForbidden ? "forbidden" : "failed" }
}
