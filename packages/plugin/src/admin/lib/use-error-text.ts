import { FetchError } from "@medusajs/js-sdk"
import { useTranslation } from "react-i18next"
import type { ContentError } from "../../definitions"

/** Whether the server said no, so that the same request would fail again. */
export const isRefusal = (error: unknown): error is FetchError =>
  error instanceof FetchError &&
  error.status !== undefined &&
  error.status < 500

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
    return codeText(error) || t("storefrontStudio.errors.unknown")
  }
}

/**
 * What to tell about a value that the server refused, or that it warned of. The
 * sales channels have texts of their own, because they are chosen and not typed.
 */
export const useContentErrorText = (): ((error: ContentError) => string) => {
  const { t, i18n } = useTranslation()
  const codeText = useCodeText()
  return (error) => {
    const key = `storefrontStudio.errors.channels.${error.code}`
    return error.path === "sales_channel_ids" && i18n.exists(key)
      ? t(key)
      : codeText(error)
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
