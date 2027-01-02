import { skipToken, useQuery, type UseQueryResult } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import type { RecordKind } from "../../../definitions/records"
import {
  PRODUCTS,
  type DescribedProduct,
  type DescriptionInList,
} from "./product-descriptions"
import { recordKeys } from "./query-keys"
import { CURRENT, readFrom, useLastError } from "./request"
import { visibilityOfProduct } from "../storefronts"
import { isForbidden, isMissing } from "./errors"
import { usePageTitle } from "../texts/use-page-title"

/** A record of Medusa, with a summary of the entry that describes it. */
export type DescribedRecord = {
  kind: RecordKind
  id: string
  title: string
  handle: string
  /** Why visitors cannot see it now, whatever its channels are. */
  hidden: "notPublished" | "inactive" | "inactiveAbove" | undefined
  /**
   * Its sales channels, or `null` for a kind that has none, which every storefront
   * shows. `"unknown"` when the user may not see them.
   */
  channels: string[] | null | "unknown"
  /** `null` when there is none yet. */
  entry: DescriptionInList | null
}

/** The key above the texts about a kind. */
export const recordTexts = (kind: RecordKind): string =>
  `storefrontStudio.${TEXTS[kind]}`

const TEXTS: Record<RecordKind, string> = {
  product: "products",
  collection: "collections",
  category: "categories",
}

/** `null` when there is none with the id. */
async function readRecord(
  kind: RecordKind,
  id: string
): Promise<DescribedRecord | null> {
  if (kind === "product") {
    const { products } = await readFrom<{ products: DescribedProduct[] }>(
      PRODUCTS,
      { id, limit: 1 }
    )
    const [product] = products
    return product
      ? { ...product, kind, ...visibilityOfProduct(product) }
      : null
  }
  const shared = { kind, channels: null }
  try {
    if (kind === "collection") {
      const { collection } = await readFrom<{
        collection: Pick<DescribedRecord, "id" | "title" | "handle" | "entry">
      }>(`/admin/content/collections/${id}`)
      return { ...collection, ...shared, hidden: undefined }
    }
    const {
      category: { name, status, ...category },
    } = await readFrom<{
      category: Pick<DescribedRecord, "id" | "handle" | "entry"> & {
        name: string
        status: "available" | "inactive" | "inactive_above"
      }
    }>(`/admin/content/categories/${id}`)
    return {
      ...category,
      ...shared,
      title: name,
      hidden:
        status === "available"
          ? undefined
          : status === "inactive"
            ? "inactive"
            : "inactiveAbove",
    }
  } catch (error) {
    if (isMissing(error)) {
      return null
    }
    throw error
  }
}

/** For a record that is shown while others change it, often in another tab. */
const ALWAYS_NEW = { ...CURRENT, refetchOnWindowFocus: "always" } as const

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

let visits = 0

/** The record and what describes it, for Medusa's own page of the record. */
export function useRecordOnItsPage(kind: RecordKind, id: string) {
  // Never what it was before the editor, which leads back to that page. A request
  // from then can still be on its way, and would be taken for the one of now.
  const [visit] = useState(() => visits++)
  const query = useQuery({
    ...ALWAYS_NEW,
    // Among the lists, which are loaded again when a first draft is stored.
    queryKey: recordKeys.list({ kind, id, visit }),
    queryFn: () => readRecord(kind, id),
    gcTime: 0,
  })
  const { data, isFetching, refetch } = query
  useReadOnFocus(refetch, true)
  const error = useLastError(query)
  return { record: data, error, isFetching, refetch: () => void refetch() }
}

/**
 * The record that the editor's entry describes. The editor works without it: a
 * draft can be saved and published, whether or not its record could be loaded.
 */
export type EditedRecord = {
  kind: RecordKind
  id: string
  /** Also the last one of a record that was deleted since. Missing when unknown. */
  name: string | undefined
  isFetching: boolean
  refetch: () => void
} & (
  | { state: "known"; record: DescribedRecord }
  | { state: "loading" | "gone" | "forbidden" | "failed"; record?: undefined }
)

/** `undefined` for an entry that describes none. */
export function useEditedRecord(
  described: { kind: RecordKind; id: string } | null | undefined
): EditedRecord | undefined {
  const pageTitle = usePageTitle()
  const query = useQuery({
    ...ALWAYS_NEW,
    queryKey: recordKeys.detail(described?.kind, described?.id),
    queryFn: described
      ? () => readRecord(described.kind, described.id)
      : skipToken,
  })
  const { data, isFetching, refetch } = query
  useReadOnFocus(refetch, Boolean(described))
  const [lastName, setLastName] = useState<string>()
  const name = data ? pageTitle(data.title) : lastName
  if (name !== lastName) {
    setLastName(name)
  }
  const failure = useLastError(query)
  if (!described) {
    return undefined
  }

  const shared = {
    kind: described.kind,
    id: described.id,
    name,
    isFetching,
    refetch: () => void refetch(),
  }
  if (data) {
    return { ...shared, state: "known", record: data }
  }
  if (data === null) {
    return { ...shared, state: "gone" }
  }
  if (!failure) {
    return { ...shared, state: "loading" }
  }
  return { ...shared, state: isForbidden(failure) ? "forbidden" : "failed" }
}
