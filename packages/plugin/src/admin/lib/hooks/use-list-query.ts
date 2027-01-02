import { useState, useSyncExternalStore } from "react"
import { useSearchParams } from "react-router-dom"
import { isDateFilter, toDateQuery } from "../date-filter"

/** `key` is the parameter's name, in the address and in the admin API. */
export type ListFilter = { key: string; label: string } & (
  | {
      type: "select"
      /** Missing while they load, and when they could not be loaded. */
      options?: { value: string; label: string }[]
      /** Whether only one option can be on, as with yes and no. */
      isSingle?: boolean
      /** What the field says that looks for one of them. Without it, there is none. */
      search?: string
    }
  | { type: "date" }
)

/** A filter that is on. Several chosen options have commas between them. */
export type ActiveFilter = { filter: ListFilter; value: string }

export type ListOrder = { key: string; label: string }

type ListOptions = {
  filters: ListFilter[]
  orders: ListOrder[]
  /** In Medusa's form: `-` is for descending. */
  defaultOrder: string
  /** How much a page of the list has. */
  pageSize?: number
}

/** Where a list keeps what it shows. */
type QueryStore = {
  params: URLSearchParams
  /** A copy of the newest one, which is not always shown yet. */
  latest: () => URLSearchParams
  set: (query: URLSearchParams, options?: { replace: boolean }) => void
}

/**
 * What a list shows, kept in the address as Medusa's own lists do: `q`, the
 * filters, `order` and `offset`, each left out when it is the default. What the
 * list does not know is ignored, such as in an old link.
 */
export function useListQuery(options: ListOptions) {
  const [params, setParams] = useSearchParams()
  return listQuery(options, { params, latest: latestQuery, set: setParams })
}

export type ListQuery = ReturnType<typeof useListQuery>

/** The same for a list in a dialog, which is not in the address. */
export function useDialogListQuery(
  options: ListOptions
): ListQuery & { reset: () => void } {
  const [store] = useState(createDialogQuery)
  const params = useSyncExternalStore(store.subscribe, store.get)
  return {
    ...listQuery(options, {
      params,
      latest: () => new URLSearchParams(store.get()),
      set: store.set,
    }),
    /** Shows all of it again, from the start. */
    reset: () => store.set(new URLSearchParams()),
  }
}

/** Has a change at once, as the address has. */
function createDialogQuery() {
  let query = new URLSearchParams()
  const listeners = new Set<() => void>()
  return {
    get: () => query,
    set: (next: URLSearchParams) => {
      query = next
      listeners.forEach((tell) => tell())
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

export function listQuery(
  { filters, orders, defaultOrder, pageSize = 20 }: ListOptions,
  { params, latest, set }: QueryStore
) {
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
      ? Math.floor(offset / pageSize)
      : 0

  /**
   * An empty value removes the parameter. Going back undoes a filter or a
   * search as a whole, not each of its options or letters.
   */
  const change = (key: string, edit: Edit) => {
    const query = latest()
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
    set(query, { replace: next !== "" && value !== "" })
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
    pageSize,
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
          filter.type === "date"
            ? toDateQuery(value)
            : filter.isSingle
              ? value
              : value.split(","),
        ])
      ),
      order,
      offset: pageIndex * pageSize,
      limit: pageSize,
    },
    /** Can be newer than `search`. */
    latestSearch: () => latest().get("q") ?? "",
    setSearch: (text: string) => change("q", () => text),
    setFilter: (filter: ListFilter, edit: Edit) =>
      change(filter.key, (value) => edit(known(filter, value))),
    setOrder: (edit: Edit) =>
      change("order", (value) => {
        const next = edit(knownOrder(value))
        return next === defaultOrder ? "" : next
      }),
    clearFilters: () => {
      const query = latest()
      for (const { key } of filters) {
        query.delete(key)
      }
      query.delete("offset")
      set(query)
    },
    /** Does nothing when it is a page of a list that has changed since. */
    goToPage: (index: number, options?: { replace: boolean }) => {
      const query = latest()
      if (query.toString() !== params.toString()) {
        return
      }
      if (index > 0) {
        query.set("offset", String(index * pageSize))
      } else {
        query.delete("offset")
      }
      set(query, options)
    },
  }
}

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
  const chosen = (filter.options ?? [])
    .map((option) => option.value)
    .filter((one) => given.includes(one))
  // Two that exclude each other, such as in an edited link, say nothing.
  return filter.isSingle && chosen.length > 1 ? "" : chosen.join(",")
}
