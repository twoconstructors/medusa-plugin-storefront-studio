import { useEffect, useRef, useState } from "react"
import { useBlocker } from "react-router-dom"
import type { DraftStore } from "../draft/draft-store"
import { firstQuestion } from "./first-question"

/**
 * Saves before the editor is left, by whatever way, and asks only when that
 * fails. During a publish or a restore it waits for the answer, and stays when that
 * was not done: the editor shows why, and outside of it nobody would know.
 * `ownPath` is the address that a new entry gets, which is not leaving.
 */
export function useLeaveGuard(
  store: Pick<
    DraftStore<never>,
    "isUnsaved" | "save" | "finish" | "giveUp" | "isBusy" | "didSucceed"
  >,
  ownPath: string | undefined
) {
  const [isAsking, setAsking] = useState(false)
  const wasBusy = useRef(false)
  const isOver = useRef(false)
  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    // Now, because it can be answered before the next render.
    wasBusy.current = store.isBusy()
    return (
      !isOver.current &&
      nextLocation.pathname !== currentLocation.pathname &&
      nextLocation.pathname !== ownPath &&
      (firstQuestion.current?.isHeld() || store.isUnsaved())
    )
  })
  /** Changes when what lies over the editor was answered. */
  const [answered, setAnswered] = useState(0)

  useEffect(() => {
    if (blocker.state !== "blocked") {
      return
    }
    const first = firstQuestion.current
    if (first?.isHeld()) {
      first.ask({
        stay: blocker.reset,
        goOn: () => setAnswered((answered) => answered + 1),
      })
      return
    }
    const isRefused = () => wasBusy.current && !store.didSucceed()
    if (!store.isBusy() && isRefused()) {
      // Another save would replace the reason.
      blocker.reset()
      return
    }
    let isCurrent = true
    void store.finish().then((isSaved) => {
      if (!isCurrent) {
        return
      }
      if (isRefused()) {
        blocker.reset()
      } else if (firstQuestion.current?.isHeld()) {
        // Typed while this was saved.
        setAnswered((answered) => answered + 1)
      } else if (isSaved) {
        blocker.proceed()
      } else {
        setAsking(true)
      }
    })
    return () => {
      isCurrent = false
    }
  }, [blocker, answered, store])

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
    /** What was edited is deleted, so there is nothing left to save or to ask. */
    drop: () => {
      isOver.current = true
      store.giveUp()
    },
  }
}
