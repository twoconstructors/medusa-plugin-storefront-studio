import { FetchError } from "@medusajs/js-sdk"
import { useTranslation } from "react-i18next"

/**
 * What to tell about a failed request: our own text for the error's code, or
 * else the server's message. When there was no answer, or the server broke, it
 * is that trying again can help.
 */
export const useErrorText = () => {
  const { t, i18n } = useTranslation()
  return (error: unknown): string => {
    const isRefused =
      error instanceof FetchError &&
      error.status !== undefined &&
      error.status < 500
    if (!isRefused) {
      return t("storefrontStudio.errors.connection")
    }
    const key = `storefrontStudio.errors.codes.${error.code}`
    if (error.code && i18n.exists(key)) {
      return t(key)
    }
    return error.message || t("storefrontStudio.errors.unknown")
  }
}
