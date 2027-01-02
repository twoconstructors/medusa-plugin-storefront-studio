import { useTranslation } from "react-i18next"
import type { DraftState } from "../draft/draft-store"
import { useTypeTexts } from "./type-texts"
import { isForbidden } from "../api/errors"
import { useCodeText } from "./use-error-text"

/**
 * Why the draft in the editor is not saved or not published, and what to do about
 * it. Only saving is tried again by itself.
 */
export const useFailureText = () => {
  const { t } = useTranslation()
  const codeText = useCodeText()
  const about = useTypeTexts()
  return (
    failure: NonNullable<DraftState<never>["failure"]>,
    {
      failed,
      isBlocked,
    }: Pick<DraftState<never>, "failed" | "isBlocked"> = {
      failed: "save",
      isBlocked: true,
    }
  ): string => {
    if (failure.reason === "refused") {
      return isForbidden(failure.error)
        ? t("storefrontStudio.permissions.refused")
        : codeText(failure.error) || t("storefrontStudio.errors.unknown")
    }
    // The one of a publish says that the changes are saved.
    const isOfSave = failed === "save" || (failed === "publish" && isBlocked)
    const key =
      failure.reason === "no_answer" && !isOfSave
        ? `no_answer_${failed}`
        : failure.reason
    return t(`storefrontStudio.editor.failure.${key}`, about)
  }
}
