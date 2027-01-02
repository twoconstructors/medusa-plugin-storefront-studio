import { useEffect, useRef } from "react"

/**
 * Gives a function that says what gets the focus after the next render, because
 * it is often there only then.
 */
export function useNextFocus(): (find: () => HTMLElement | null) => void {
  const next = useRef<() => HTMLElement | null>(undefined)
  useEffect(() => {
    const element = next.current?.()
    next.current = undefined
    element?.focus()
    element?.scrollIntoView({ block: "nearest" })
  })
  return (find) => {
    next.current = find
  }
}
