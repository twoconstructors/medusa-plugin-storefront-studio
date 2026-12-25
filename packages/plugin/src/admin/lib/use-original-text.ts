import { useTranslation } from "react-i18next"

/**
 * A text below `storefrontStudio.editor.translate` that names the language of
 * the original, if that is known.
 */
export const useOriginalText = (originalName: string | undefined) => {
  const { t } = useTranslation()
  return (key: string, values: Record<string, string> = {}): string =>
    t(`storefrontStudio.editor.translate.${key}`, {
      ...values,
      language: originalName,
      context: originalName === undefined ? "unnamed" : undefined,
    })
}
