import { useTranslation } from "react-i18next"
import type { DefinitionDescription } from "../../definitions"
import { useDefinitionTexts } from "./definitions"

/** A text as the browser shows it, which is also how someone can type it. */
export const asShown = (text: string) =>
  text.normalize("NFC").replace(/\s+/g, " ").trim()

/**
 * What to call an entry of any type: by its title, or by its type when that gives it
 * none, such as "Site settings".
 */
export const useEntryTitle = (types: DefinitionDescription[] | undefined) => {
  const pageTitle = usePageTitle()
  const { labelOf } = useDefinitionTexts("content_types")
  return ({ type, title }: { type: string; title: string }): string => {
    const definition = types?.find((known) => known.type === type)
    return asShown(title) === "" && definition?.is_addressed === false
      ? labelOf(definition)
      : pageTitle(title)
  }
}

/** What to call a page: by its title, or "Untitled". */
export const usePageTitle = () => {
  const { t } = useTranslation()
  return (title: string): string =>
    asShown(title) || t("storefrontStudio.pages.untitled")
}
