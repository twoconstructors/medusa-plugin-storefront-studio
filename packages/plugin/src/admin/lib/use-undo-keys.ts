import { useEffect, useRef } from "react"
import { isDragging } from "./dragging"
import { DRAFT_FORM } from "./edited-type"
import { undoKeyOf } from "./undo"

type Kind = "undo" | "redo"

/** Also when nothing has the focus: a form that is no dialog can lose it. */
const isInEditor = (target: EventTarget | null): boolean =>
  target === document.body ||
  (target instanceof Element && target.closest(DRAFT_FORM) !== null)

/**
 * The keys to undo and to redo in the editor, in every field of it: the browser's
 * own list knows only what was typed, and not in which part of the page. Dialogs and
 * drawers over the form are elsewhere in the document, and keep the browser's, as far
 * as it stays in them.
 */
export function useUndoKeys(onStep: (kind: Kind) => void): void {
  const step = useRef(onStep)
  step.current = onStep
  useEffect(() => {
    const listen = (event: KeyboardEvent) => {
      const kind = undoKeyOf(event)
      const { target } = event
      if (kind === undefined || !(target instanceof HTMLElement)) {
        return
      }
      // Also when there is nothing to undo, or the browser would find something.
      event.preventDefault()
      if (isInEditor(target)) {
        event.stopPropagation()
        if (!isDragging()) {
          step.current(kind)
        }
      } else if (target.matches("input, textarea, [contenteditable=true]")) {
        undoOutside(target, kind)
      }
    }
    // Before a field sees it.
    document.addEventListener("keydown", listen, { capture: true })
    return () =>
      document.removeEventListener("keydown", listen, { capture: true })
  }, [])
}

/**
 * The browser's own undo, in a field of a dialog. Chromium has one list for the whole
 * document, and goes on in the form behind when the field has nothing left. That is
 * put back before anyone sees it.
 */
function undoOutside(field: HTMLElement, kind: Kind): void {
  let isInForm = false
  const listen = (event: Event) => {
    if (isInEditor(event.target)) {
      isInForm = true
      event.stopPropagation()
    }
  }
  document.addEventListener("input", listen, { capture: true })
  document.execCommand(kind)
  if (isInForm) {
    document.execCommand(kind === "undo" ? "redo" : "undo")
    field.focus()
  }
  document.removeEventListener("input", listen, { capture: true })
}
