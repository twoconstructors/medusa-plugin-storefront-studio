import { useTranslation } from "react-i18next"

/** A text as the browser shows it, which is also how someone can type it. */
export const asShown = (text: string) =>
  text.normalize("NFC").replace(/\s+/g, " ").trim()

/** What to call a page: by its title, or "Untitled". */
export const usePageTitle = () => {
  const { t } = useTranslation()
  return (title: string): string =>
    asShown(title) || t("storefrontStudio.pages.untitled")
}
