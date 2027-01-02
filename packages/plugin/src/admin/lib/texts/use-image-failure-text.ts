import { useTranslation } from "react-i18next"
import type { useSaveImage } from "../api/images"
import { isRefusal } from "../api/errors"
import { useErrorText } from "./use-error-text"

/** Why the texts of an image are not saved, or may not be. */
export const useImageFailureText = () => {
  const { t } = useTranslation()
  const errorText = useErrorText()
  return ({
    error,
    isUnknown,
  }: Pick<ReturnType<typeof useSaveImage>, "error" | "isUnknown">): string => {
    const reason =
      isRefusal(error) && error.status === 401
        ? t("storefrontStudio.editor.failure.signed_out")
        : errorText(error)
    const failed = t(
      isUnknown
        ? "storefrontStudio.media.image.maybeSaved"
        : "storefrontStudio.editor.failed.save"
    )
    return `${failed} ${reason}`
  }
}
