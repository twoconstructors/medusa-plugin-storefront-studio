import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react"

/** An attempt to leave the editor, which waits. */
type Leaving = { stay: () => void; goOn: () => void }

type FirstQuestion = {
  /** Whether there is something to lose, or being saved. */
  isHeld: () => boolean
  ask: (leaving: Leaving) => void
}

/**
 * What lies over the editor and is asked about before the page is. React Router asks
 * only one guard, the one that came last, and a second one would come a moment late.
 * So the editor's guard asks this one itself. There is one editor at a time.
 */
export const firstQuestion: { current: FirstQuestion | undefined } = {
  current: undefined,
}

/**
 * For a drawer over the editor that has a text of its own to lose. `leaving` is there
 * while an attempt to leave waits for it. A save is waited for: when it closes the
 * drawer, the attempt goes on, and when it leaves something to read, it is called off.
 */
export const useFirstQuestion = (isUnsaved: boolean, isSaving: boolean) => {
  const [leaving, setLeaving] = useState<Leaving>()
  const isHeld = useRef(false)
  const waiting = useRef<Leaving>(undefined)
  useLayoutEffect(() => {
    isHeld.current = isUnsaved || isSaving
  })
  useLayoutEffect(() => {
    firstQuestion.current = {
      isHeld: () => isHeld.current,
      ask: (leaving) => {
        waiting.current = leaving
        setLeaving(leaving)
      },
    }
    return () => {
      firstQuestion.current = undefined
      waiting.current?.goOn()
      waiting.current = undefined
    }
  }, [])

  const answer = (how: keyof Leaving) => {
    const attempt = waiting.current
    waiting.current = undefined
    setLeaving(undefined)
    attempt?.[how]()
  }
  const isHeldNow = isUnsaved || isSaving
  const callOff = useEffectEvent(() => answer("stay"))
  useEffect(() => {
    if (leaving && !isHeldNow) {
      // It also answers whoever waits, which is the editor's guard.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      callOff()
    }
  }, [leaving, isHeldNow])

  useEffect(() => {
    if (!isHeldNow) {
      return
    }
    const ask = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener("beforeunload", ask)
    return () => window.removeEventListener("beforeunload", ask)
  }, [isHeldNow])

  return {
    leaving,
    stay: () => answer("stay"),
    /** Only once the drawer closes too. */
    goOn: () => answer("goOn"),
  }
}
