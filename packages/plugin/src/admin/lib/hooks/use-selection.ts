import { useState } from "react"
import type { ListQuery } from "./use-list-query"

/** What is chosen in a list, and for which search, filters, order and page. */
type Selected = {
  shownFor: string
  ids: ReadonlySet<string>
  /** Whether it can have rows of other pages. */
  isFromAll: boolean
}

/**
 * The rows of a list that are selected. Another search, filter, order or page drops
 * them, so that nothing is deleted that is out of sight, unless all were asked for.
 */
export function useSelection(
  { request }: ListQuery,
  rows: { id: string }[] | undefined
) {
  const [selected, setSelected] = useState<Selected>()
  const shownFor = JSON.stringify(request)
  if (selected && selected.shownFor !== shownFor) {
    // Or it would be there again on the way back.
    setSelected(undefined)
  }
  const pageIds = rows?.map(({ id }) => id) ?? []

  const isCurrent = selected?.shownFor === shownFor
  const ids = !isCurrent
    ? []
    : selected.isFromAll
      ? [...selected.ids]
      : // One that was deleted meanwhile is not in the list any more.
        pageIds.filter((id) => selected.ids.has(id))
  const chosen = new Set(ids)
  const isFromAll = isCurrent && selected.isFromAll
  const set = (ids: Iterable<string>, isFromAll: boolean) =>
    setSelected({ shownFor, ids: new Set(ids), isFromAll })

  return {
    ids,
    /** Which list it is, for `selectAll`. */
    shownFor,
    isFromAll,
    has: (id: string) => chosen.has(id),
    /** Of the rows on this page. */
    onPage: pageIds.every((id) => chosen.has(id))
      ? true
      : pageIds.some((id) => chosen.has(id))
        ? ("indeterminate" as const)
        : false,
    toggle: (id: string) =>
      set(
        chosen.has(id) ? ids.filter((one) => one !== id) : [...ids, id],
        isFromAll
      ),
    /** Selects this page, or nothing at all when all of it is selected. */
    togglePage: () =>
      pageIds.every((id) => chosen.has(id))
        ? setSelected(undefined)
        : set([...ids, ...pageIds], isFromAll),
    /** For ids of any page. Does nothing when they are those of an earlier list. */
    selectAll: (ids: string[], foundFor: string) => {
      if (foundFor === shownFor) {
        set(ids, true)
      }
    },
    clear: () => setSelected(undefined),
  }
}

export type Selection = ReturnType<typeof useSelection>
