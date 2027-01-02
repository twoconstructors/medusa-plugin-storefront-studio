import { FetchError } from "@medusajs/js-sdk"
import { useTranslation } from "react-i18next"

/**
 * Whether the server said no, so that the same request would fail again. Medusa's own
 * errors have a code from 2.24.0 only, and those of `postWithDetails` always.
 */
export const isRefusal = (
  error: unknown
): error is FetchError & { code?: string } =>
  error instanceof FetchError &&
  error.status !== undefined &&
  error.status < 500

/** Whether the user's role may not do it. Medusa's own text is for developers. */
export const isForbidden = (error: unknown): boolean =>
  isRefusal(error) && error.status === 403

/** Whether what was asked for does not exist, or not any more. */
export const isMissing = (error: unknown): boolean =>
  isRefusal(error) && error.status === 404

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
