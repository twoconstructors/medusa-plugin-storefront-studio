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

  const givenOrder = params.get("order") ?? ""
  const order = orders.some(({ key }) => key === givenOrder.replace(/^-/, ""))
    ? givenOrder
    : defaultOrder

  const offset = Number(params.get("offset"))
  const pageIndex =
    Number.isSafeInteger(offset) && offset > 0
      ? Math.floor(offset / PAGE_SIZE)
      : 0

  /**
   * An empty value removes the parameter. Going back undoes a filter or a
   * search as a whole, not each of its options or letters.
   */
  const change = (key: string, value: string) =>
    setParams(
      (current) => {
        if (value === "") {
          current.delete(key)
        } else {
          current.set(key, value)
        }
        current.delete("offset")
        return current
      },
      { replace: value !== "" && params.has(key) }
    )

  return {
    search,
    active,
    order,
    pageIndex,
    /** Whether the list can leave something out. */
    isNarrowed: active.length > 0 || search.trim() !== "",
    /** Not while a filter of the address waits for its options. */
    isReady: !filters.some(
      (filter) =>
        filter.type === "select" && !filter.options && params.has(filter.key)
    ),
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
    setSearch: (text: string) => change("q", text),
    setFilter: change,
    setOrder: (next: string) =>
      change("order", next === defaultOrder ? "" : next),
    clearFilters: () =>
      setParams((current) => {
        for (const { key } of filters) {
          current.delete(key)
        }
        current.delete("offset")
        return current
      }),
    goToPage: (index: number, options?: { replace: boolean }) =>
      setParams((current) => {
        if (index > 0) {
          current.set("offset", String(index * PAGE_SIZE))
        } else {
          current.delete("offset")
        }
        return current
      }, options),
  }
}

export type ListQuery = ReturnType<typeof useListQuery>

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
