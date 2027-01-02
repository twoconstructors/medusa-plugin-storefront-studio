import { useTranslation } from "react-i18next"
import { isForbidden, isRefusal } from "../api/errors"

/**
 * What to tell about a failed request: our own text for the error's code, or
 * else the server's message. When there was no answer, or the server broke, it
 * is that trying again can help.
 */
export const useErrorText = () => {
  const { t } = useTranslation()
  const codeText = useCodeText()
  return (error: unknown): string => {
    if (!isRefusal(error)) {
      return t("storefrontStudio.errors.connection")
    }
    return isForbidden(error)
      ? t("storefrontStudio.permissions.refused")
      : codeText(error) || t("storefrontStudio.errors.unknown")
  }
}

/** Our own text for a code, or else the server's message. */
export const useCodeText = () => {
  const { t, i18n } = useTranslation()
  return ({ code, message }: { code?: string; message: string }): string => {
    const key = `storefrontStudio.errors.codes.${code}`
    return code && i18n.exists(key) ? t(key) : message
  }
}
