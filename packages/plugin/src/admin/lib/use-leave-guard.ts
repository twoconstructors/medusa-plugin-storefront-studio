import { useEffect, useRef, useState } from "react"
import { useBlocker } from "react-router-dom"
import type { DraftState, DraftStore } from "./draft-store"

/**
 * Saves before the editor is left, by whatever way, and asks only when that
 * fails. During a publish it waits for the answer, and stays when that is no.
 * `ownPath` is the address that a new entry gets, which is not leaving.
 */
export function useLeaveGuard(
  store: Pick<DraftStore<never>, "isUnsaved" | "save" | "finish" | "giveUp"> & {
    getState: () => Pick<DraftState<never>, "progress">
  },
  ownPath: string | undefined
) {
  const [isAsking, setAsking] = useState(false)
  const wasPublishing = useRef(false)
  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    // Now, because the publish can be answered before the next render.
    wasPublishing.current = store.getState().progress === "publishing"
    return (
      nextLocation.pathname !== currentLocation.pathname &&
      nextLocation.pathname !== ownPath &&
      store.isUnsaved()
    )
  })

  useEffect(() => {
    if (blocker.state !== "blocked") {
      return
    }
    let isCurrent = true
    void store.finish().then((isSaved) => {
      if (!isCurrent) {
        return
      }
      if (wasPublishing.current && store.getState().progress !== "live") {
        // The editor shows why. Outside of it, nobody would know.
        blocker.reset()
      } else if (isSaved) {
        blocker.proceed()
      } else {
        setAsking(true)
      }
    })
    return () => {
      isCurrent = false
    }
  }, [blocker.state])

  // A tab cannot wait for a save. The browser asks while the save runs, so that
  // one who stays or hesitates has it.
  useEffect(() => {
    const ask = (event: BeforeUnloadEvent) => {
      if (store.isUnsaved()) {
        void store.save()
        event.preventDefault()
      }
    }
    window.addEventListener("beforeunload", ask)
    return () => window.removeEventListener("beforeunload", ask)
  }, [store])

  return {
    /** From the attempt to leave until it is done or called off. */
    isLeaving: blocker.state !== "unblocked",
    /** Whether to ask, because not everything could be saved. */
    isAsking,
    stay: () => {
      setAsking(false)
      blocker.reset?.()
    },
    leave: () => {
      store.giveUp()
      setAsking(false)
      blocker.proceed?.()
    },
  }
}
