import { useSearchParams } from "react-router-dom"
import { isDateFilter, toDateQuery } from "./date-filter"

export const PAGE_SIZE = 20

/** `key` is the parameter's name, in the address and in the admin API. */
export type ListFilter = { key: string; label: string } & (
  | {
      type: "select"
      /** Missing while they load, and when they could not be loaded. */
      options?: { value: string; label: string }[]
    }
  | { type: "date" }
)

/** A filter that is on. Several chosen options have commas between them. */
export type ActiveFilter = { filter: ListFilter; value: string }

export type ListOrder = { key: string; label: string }

/**
 * What a list shows, kept in the address as Medusa's own lists do: `q`, the
 * filters, `order` and `offset`, each left out when it is the default. What the
 * list does not know is ignored, such as in an old link.
 */
export function useListQuery({
  filters,
  orders,
  defaultOrder,
}: {
  filters: ListFilter[]
  orders: ListOrder[]
  /** In Medusa's form: `-` is for descending. */
  defaultOrder: string
}) {
  const [params, setParams] = useSearchParams()

  const search = params.get("q") ?? ""
  const active = [...new Set(params.keys())].flatMap((key): ActiveFilter[] => {
    const filter = filters.find((filter) => filter.key === key)
    const value = filter && known(filter, params.get(key) ?? "")
    return value ? [{ filter, value }] : []
  })

  const knownOrder = (value: string) =>
    orders.some(({ key }) => key === value.replace(/^-/, ""))
      ? value
      : defaultOrder
  const order = knownOrder(params.get("order") ?? "")

  const offset = Number(params.get("offset"))
  const pageIndex =
    Number.isSafeInteger(offset) && offset > 0
      ? Math.floor(offset / PAGE_SIZE)
      : 0

  /**
   * An empty value removes the parameter. Going back undoes a filter or a
   * search as a whole, not each of its options or letters.
   */
  const change = (key: string, edit: Edit) => {
    const query = latestQuery()
    const value = query.get(key) ?? ""
    const next = edit(value)
    if (next === value) {
      return
    }
    if (next === "") {
      query.delete(key)
    } else {
      query.set(key, next)
    }
    query.delete("offset")
    setParams(query, { replace: next !== "" && value !== "" })
  }

  /** The filters of the address that have no options yet. */
  const waitsFor = filters
    .filter(
      (filter) =>
        filter.type === "select" && !filter.options && params.has(filter.key)
    )
    .map(({ key }) => key)

  return {
    search,
    active,
    order,
    pageIndex,
    /** Whether the list can leave something out. */
    isNarrowed: active.length > 0 || search.trim() !== "",
    waitsFor,
    /** Not while a filter of the address waits for its options. */
    isReady: waitsFor.length === 0,
    /** For the admin API. */
    request: {
      q: search.trim() || undefined,
      ...Object.fromEntries(
        active.map(({ filter, value }) => [
          filter.key,
          filter.type === "date" ? toDateQuery(value) : value.split(","),
        ])
      ),
      order,
      offset: pageIndex * PAGE_SIZE,
      limit: PAGE_SIZE,
    },
    /** Can be newer than `search`. */
    latestSearch: () => latestQuery().get("q") ?? "",
    setSearch: (text: string) => change("q", () => text),
    setFilter: (filter: ListFilter, edit: Edit) =>
      change(filter.key, (value) => edit(known(filter, value))),
    setOrder: (edit: Edit) =>
      change("order", (value) => {
        const next = edit(knownOrder(value))
        return next === defaultOrder ? "" : next
      }),
    clearFilters: () => {
      const query = latestQuery()
      for (const { key } of filters) {
        query.delete(key)
      }
      query.delete("offset")
      setParams(query)
    },
    /** Does nothing when it is a page of a list that has changed since. */
    goToPage: (index: number, options?: { replace: boolean }) => {
      const query = latestQuery()
      if (query.toString() !== params.toString()) {
        return
      }
      if (index > 0) {
        query.set("offset", String(index * PAGE_SIZE))
      } else {
        query.delete("offset")
      }
      setParams(query, options)
    },
  }
}

export type ListQuery = ReturnType<typeof useListQuery>

/** Makes the new value from the latest one, which is not always shown yet. */
export type Edit = (value: string) => string

/**
 * The address has a change at once, but React Router renders it a little later.
 * Until then, `useSearchParams` has the query from before it, also for a
 * function given to `setParams`, and the next change would undo the last one.
 */
const latestQuery = () => new URLSearchParams(window.location.search)

/** The part of a value that the filter knows, each option once. */
const known = (filter: ListFilter, value: string): string => {
  if (filter.type === "date") {
    return isDateFilter(value) ? value : ""
  }
  const given = value.split(",")
  return (filter.options ?? [])
    .flatMap((option) => (given.includes(option.value) ? option.value : []))
    .join(",")
}
