import { useTranslation } from "react-i18next"
import type { DraftState } from "./draft-store"
import { useCodeText } from "./use-error-text"

/** Why the draft in the editor is not saved, and what to do about it. */
export const useFailureText = () => {
  const { t } = useTranslation()
  const codeText = useCodeText()
  return (failure: NonNullable<DraftState<never>["failure"]>): string =>
    failure.reason === "refused"
      ? codeText(failure.error) || t("storefrontStudio.errors.unknown")
      : t(`storefrontStudio.editor.failure.${failure.reason}`)
}
