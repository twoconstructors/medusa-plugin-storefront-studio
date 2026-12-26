import { useEffect, useRef } from "react"
import { useBlocker } from "react-router-dom"

/**
 * Asks before the address changes while a form has something that is not saved,
 * by whatever way it is left. While it is being saved, leaving waits for that.
 * An editor that saves by itself has `useLeaveGuard`.
 */
export function useDiscardGuard({
  isUnsaved,
  isSaving,
}: {
  isUnsaved: boolean
  isSaving: boolean
}) {
  const isOver = useRef(false)
  const isHeld = isUnsaved || isSaving
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      isHeld &&
      !isOver.current &&
      nextLocation.pathname !== currentLocation.pathname
  )
  const latest = useRef(blocker)
  useEffect(() => {
    latest.current = blocker
  })

  useEffect(() => {
    if (!isHeld) {
      return
    }
    const ask = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener("beforeunload", ask)
    return () => window.removeEventListener("beforeunload", ask)
  }, [isHeld])

  return {
    isAsking: blocker.state === "blocked" && !isSaving,
    stay: () => blocker.reset?.(),
    leave: () => blocker.proceed?.(),
    /** Leaves without asking, to where someone already wanted to go, or else by `close`. */
    finish: (close: () => void) => {
      isOver.current = true
      if (latest.current.state === "blocked") {
        latest.current.proceed()
      } else {
        close()
      }
    },
  }
}
