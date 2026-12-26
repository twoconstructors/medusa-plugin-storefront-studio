import {
  keepPreviousData,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import type { ContentError } from "../../definitions"
import { MAX_PRODUCTS } from "../../definitions/fields"
import { QUERY_KEY } from "./entries"
import type { ReferenceKind } from "./references"
import { sdk } from "./sdk"
import { isRefusal } from "./use-error-text"
import { asShown } from "./use-page-title"

/** Of a product in Medusa. A storefront only gets one that is published. */
export const PRODUCT_STATUSES = [
  "published",
  "draft",
  "proposed",
  "rejected",
] as const

/** The parts of a product of Medusa that the screens use. */
export type ListedProduct = {
  id: string
  title: string
  thumbnail: string | null
  status: (typeof PRODUCT_STATUSES)[number]
  collection: { id: string; title: string } | null
}

type Listed = { id: string; title: string }

const PRODUCT_FIELDS =
  "id,title,thumbnail,status,collection.id,collection.title"

/** How long a request may take, in milliseconds. */
const REQUEST_TIMEOUT = 60_000

/** How long the names in a form are not read again, in milliseconds. */
const NAMED_FOR = 60_000

/** An error now and not a wait, and only one more try. */
const REQUEST = {
  networkMode: "always",
  retry: (count: number, error: Error) => !isRefusal(error) && count < 1,
} as const

/**
 * What is known of a product or a collection that a draft names. The title of one
 * that is gone is the last one that was seen here, if there was any.
 */
type Named = { id: string; title: string | undefined; isGone: boolean }

const nameKey = (kind: ReferenceKind, id: string) => [
  QUERY_KEY,
  "name",
  kind,
  id,
]

const lastNamed = (client: QueryClient, kind: ReferenceKind, id: string) =>
  client.getQueryData<Named>(nameKey(kind, id))

/** So that what is chosen from a list has its name at once. */
function remember(client: QueryClient, kind: ReferenceKind, listed: Listed[]) {
  for (const { id, title } of listed) {
    client.setQueryData<Named>(nameKey(kind, id), { id, title, isGone: false })
  }
}

/** While another page or other filters load, `data` is the list before them. */
export function useProducts(query: {
  q?: string
  order: string
  offset: number
  limit: number
}) {
  const client = useQueryClient()
  return useQuery({
    ...REQUEST,
    queryKey: [QUERY_KEY, "products", query],
    queryFn: async () => {
      const { products, count } = await sdk.client.fetch<{
        products: ListedProduct[]
        count: number
      }>("/admin/products", {
        query: { ...query, fields: PRODUCT_FIELDS },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT),
      })
      remember(client, "products", products)
      return { products, count }
    },
    placeholderData: keepPreviousData,
    // Medusa's own screens change products without telling this query.
    staleTime: 0,
  })
}

/** How many collections are shown at once. A search finds the others. */
const SHOWN_COLLECTIONS = 20

export function useCollections(search: string) {
  const client = useQueryClient()
  const q = search.trim() || undefined
  return useQuery({
    ...REQUEST,
    queryKey: [QUERY_KEY, "collections", q],
    queryFn: async () => {
      const { collections, count } = await sdk.client.fetch<{
        collections: Listed[]
        count: number
      }>("/admin/collections", {
        query: {
          q,
          fields: "id,title",
          order: "title",
          limit: SHOWN_COLLECTIONS,
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT),
      })
      remember(client, "collection", collections)
      return { collections, count }
    },
    placeholderData: keepPreviousData,
    staleTime: 0,
  })
}

async function readNames(
  client: QueryClient,
  kind: ReferenceKind,
  ids: string[]
): Promise<Named[]> {
  const listed: Listed[] = []
  // A form has no more in one field, but the list of changes can have.
  for (let start = 0; start < ids.length; start += MAX_PRODUCTS) {
    const id = ids.slice(start, start + MAX_PRODUCTS)
    const options = {
      query: { id, fields: "id,title", limit: id.length },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT),
    }
    if (kind === "products") {
      const answer = await sdk.client.fetch<{ products: Listed[] }>(
        "/admin/products",
        options
      )
      listed.push(...answer.products)
    } else {
      const answer = await sdk.client.fetch<{ collections: Listed[] }>(
        "/admin/collections",
        options
      )
      listed.push(...answer.collections)
    }
  }
  remember(client, kind, listed)
  return ids.map((id) => {
    const found = listed.find((one) => one.id === id)
    return {
      id,
      title: found?.title ?? lastNamed(client, kind, id)?.title,
      isGone: !found,
    }
  })
}

/**
 * What to call the products or the collection that a draft names. One that does
 * not exist any more is told apart from one whose name could not be loaded, such
 * as for a user whose role may not see products.
 */
export function useReferenceNames(
  kind: ReferenceKind,
  ids: string[],
  /** Why the server refused what names them, which is another object each time. */
  refusal?: ContentError
) {
  const { t } = useTranslation()
  const client = useQueryClient()
  // Another order needs no other names.
  const known = [...new Set(ids)].sort()
  const { data, error, isPending, isFetching, refetch } = useQuery({
    ...REQUEST,
    queryKey: [QUERY_KEY, "names", kind, known],
    queryFn: () => readNames(client, kind, known),
    enabled: known.length > 0,
    placeholderData: keepPreviousData,
    staleTime: NAMED_FOR,
  })
  useEffect(() => {
    // The server can know better, such as of one that was deleted meanwhile, and
    // more with a second refusal than with the first.
    if (refusal && known.length > 0) {
      void refetch()
    }
  }, [refusal])
  // TanStack Query forgets an error without data as soon as it tries again.
  const [lastError, setLastError] = useState(error)
  if (!isPending && lastError !== error) {
    setLastError(error)
  }

  const find = (id: string): Named | undefined =>
    data?.find((one) => one.id === id) ?? lastNamed(client, kind, id)
  const failure = known.length === 0 ? null : isPending ? lastError : error
  const isGone = (id: string) => find(id)?.isGone ?? false
  const texts = `storefrontStudio.editor.${kind}`
  return {
    /** Why they could not be loaded, also while that is tried again. */
    error: failure,
    isFetching,
    refetch,
    isGone,
    /** For a place that always needs a text. */
    textOf: (id: string): string => {
      const title = find(id)?.title
      const name = title === undefined ? undefined : asShown(title)
      if (isGone(id)) {
        return name === undefined
          ? t(`${texts}.gone`)
          : t(`${texts}.goneNamed`, { name })
      }
      return (
        name ??
        (failure
          ? t(`${texts}.unnamed`)
          : // It is there in a moment.
            "…")
      )
    },
  }
}

export type ReferenceNames = ReturnType<typeof useReferenceNames>
