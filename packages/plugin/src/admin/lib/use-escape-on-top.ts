import { useEffect, useState } from "react"
import { flushSync } from "react-dom"

/**
 * Lets Escape close only what is on top. A dialog that opens over another one, such
 * as a drawer over the editor, listens at once, but the one below stops only after its
 * next render. An Escape in between would close both, so React renders first what
 * it still has to.
 */
export function useEscapeOnTop(): void {
  const [, render] = useState({})
  useEffect(() => {
    const listen = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        flushSync(() => render({}))
      }
    }
    // On the window, because the dialogs listen in the capture phase of the document.
    window.addEventListener("keydown", listen, { capture: true })
    return () =>
      window.removeEventListener("keydown", listen, { capture: true })
  }, [])
}
