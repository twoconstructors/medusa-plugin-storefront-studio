import { useTranslation } from "react-i18next"
import type { DraftState } from "./draft-store"
import { useCodeText } from "./use-error-text"

/**
 * Why the draft in the editor is not saved or not published, and what to do about
 * it. Only saving is tried again by itself.
 */
export const useFailureText = () => {
  const { t } = useTranslation()
  const codeText = useCodeText()
  return (
    failure: NonNullable<DraftState<never>["failure"]>,
    failed: DraftState<never>["failed"] = "save"
  ): string => {
    if (failure.reason === "refused") {
      return codeText(failure.error) || t("storefrontStudio.errors.unknown")
    }
    const key =
      failure.reason === "no_answer" && failed !== "save"
        ? `no_answer_${failed}`
        : failure.reason
    return t(`storefrontStudio.editor.failure.${key}`)
  }
}
