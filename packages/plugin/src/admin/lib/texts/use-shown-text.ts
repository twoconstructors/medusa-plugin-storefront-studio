import { use } from "react"
import { useTranslation } from "react-i18next"
import type { DraftBlock } from "../../../definitions"
import { ORIGINAL } from "../../../definitions/locales"
import { shownLocales } from "../draft/block-languages"
import { toLocale } from "./use-edited-at"
import { LanguagesContext } from "./use-readable"

/** Names languages in the middle of a sentence, such as "English and Latvian". */
export const useLanguageNames = () => {
  const { t, i18n } = useTranslation()
  const { original, nameOf } = use(LanguagesContext)
  return (codes: string[]): string =>
    new Intl.ListFormat(toLocale(i18n.language)).format(
      codes.map((code) =>
        code === ORIGINAL
          ? (original?.name ??
            t("storefrontStudio.editor.blocks.languages.theOriginal"))
          : nameOf(code)
      )
    )
}

/**
 * Says where a block is shown, such as "Shown in Latvian only", or in the middle of
 * a line. `undefined` when that is everywhere, or not known yet.
 */
export const useShownText = () => {
  const { t } = useTranslation()
  const { locales: codes, state } = use(LanguagesContext)
  const namesOf = useLanguageNames()
  return (
    { locales }: Pick<DraftBlock, "locales">,
    place?: "inLine"
  ): string | undefined => {
    if (locales === null || state === "loading") {
      return undefined
    }
    // Without the store's languages, what is chosen is all that is known.
    const shown = state === "failed" ? locales : shownLocales(locales, codes)
    if (state === "known" && shown.length > codes.length) {
      return undefined
    }
    return shown.length === 0
      ? t("storefrontStudio.editor.blocks.languages.nowhere", { context: place })
      : t("storefrontStudio.editor.blocks.languages.only", {
          languages: namesOf(shown),
          context: place,
        })
  }
}
