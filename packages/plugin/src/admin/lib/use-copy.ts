import { useState } from "react"
import { useTranslation } from "react-i18next"

/**
 * Copies texts. `note` says what came of it, for a `role="status"`: a screen reader
 * does not see that a text was copied.
 */
export function useCopy() {
  const { t } = useTranslation()
  const [note, setNote] = useState("")
  const copy = async (text: string, done: string) => {
    try {
      // Missing without https, and then an error like any other.
      await navigator.clipboard.writeText(text)
      setNote(done)
    } catch {
      setNote(t("storefrontStudio.editor.changes.copyFailed"))
    }
  }
  return { note, copy }
}
