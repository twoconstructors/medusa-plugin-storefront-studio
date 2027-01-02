import {
  keepPreviousData,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query"
import { useEffect, useEffectEvent } from "react"
import { useTranslation } from "react-i18next"
import type { ContentError } from "../../../definitions"
import { MAX_PRODUCTS } from "../../../definitions/fields"
import { productKeys } from "./query-keys"
import { inTime, LISTED, NAMED, useLastError } from "./request"
import type { ReferenceKind } from "../references"
import { sdk } from "./sdk"
import { usePageTitle } from "../texts/use-page-title"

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

export type Listed = { id: string; title: string }

const PRODUCT_FIELDS =
  "id,title,thumbnail,status,collection.id,collection.title"

/**
 * What is known of a product or a collection that a draft names. The title of one
 * that is gone is the last one that was seen here, if there was any.
 */
type Named = { id: string; title: string | undefined; isGone: boolean }

const nameKey = (kind: ReferenceKind, id: string) =>
  productKeys.detail("name", kind, id)

const lastNamed = (client: QueryClient, kind: ReferenceKind, id: string) =>
  client.getQueryData<Named>(nameKey(kind, id))

/** So that what is chosen from a list has its name at once. */
export function remember(client: QueryClient, kind: ReferenceKind, listed: Listed[]) {
  for (const { id, title } of listed) {
    client.setQueryData<Named>(nameKey(kind, id), { id, title, isGone: false })
  }
}

export function useProducts(query: {
  q?: string
  order: string
  offset: number
  limit: number
}) {
  const client = useQueryClient()
  return useQuery({
    ...LISTED,
    queryKey: productKeys.list(query),
    queryFn: async () => {
      const { products, count } = await inTime(
        sdk.admin.product.list({ ...query, fields: PRODUCT_FIELDS })
      )
      remember(client, "products", products)
      return { products: products as ListedProduct[], count }
    },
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
    const query = { id, fields: "id,title", limit: id.length }
    if (kind === "products") {
      const answer = await inTime(sdk.admin.product.list(query))
      listed.push(...answer.products)
    } else {
      const answer = await inTime(sdk.admin.productCollection.list(query))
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
  const query = useQuery({
    ...NAMED,
    queryKey: productKeys.detail("names", kind, known),
    queryFn: () => readNames(client, kind, known),
    enabled: known.length > 0,
    placeholderData: keepPreviousData,
  })
  const { data, isFetching, refetch } = query
  const readAgain = useEffectEvent(() => {
    if (known.length > 0) {
      void refetch()
    }
  })
  useEffect(() => {
    // The server can know better, such as of one that was deleted meanwhile, and
    // more with a second refusal than with the first.
    if (refusal) {
      readAgain()
    }
  }, [refusal])
  const lastError = useLastError(query)

  const find = (id: string): Named | undefined =>
    data?.find((one) => one.id === id) ?? lastNamed(client, kind, id)
  const failure = known.length === 0 ? null : lastError
  const isGone = (id: string) => find(id)?.isGone ?? false
  const pageTitle = usePageTitle()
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
      const name = title === undefined ? undefined : pageTitle(title)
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
