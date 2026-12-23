import { useSearchParams } from "react-router-dom"

export const PAGE_SIZE = 20

/**
 * The page of a list, kept in the address as Medusa's own lists do: `offset` is
 * left out on the first page. An `offset` that is no number gives the first.
 */
export function useListPage() {
  const [params, setParams] = useSearchParams()
  const offset = Number(params.get("offset"))
  const pageIndex =
    Number.isSafeInteger(offset) && offset > 0
      ? Math.floor(offset / PAGE_SIZE)
      : 0

  const goToPage = (index: number, options?: { replace: boolean }) =>
    setParams((current) => {
      const next = new URLSearchParams(current)
      if (index > 0) {
        next.set("offset", String(index * PAGE_SIZE))
      } else {
        next.delete("offset")
      }
      return next
    }, options)

  return { pageIndex, goToPage }
}
