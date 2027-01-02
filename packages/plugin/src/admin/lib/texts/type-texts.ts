import { useContext } from "react"
import { useTranslation } from "react-i18next"
import { useDefinitionTexts } from "./definitions"
import {
  EditedTypeContext,
  isStoreType,
  POST,
  POST_CATEGORY,
  textContextOf,
} from "../draft/edited-type"
import { useDefinitions } from "../api/entries"
import { inSentence } from "./use-content-error-text"

/** What `t` needs for the texts about an entry of a type. */
export type TypeTexts = {
  /** Which of our texts fits. See `textContextOf`. */
  context?: string
  /** What to call one inside a sentence, such as "shop location". */
  entry?: string
  entries?: string
}

/**
 * For `t`, by the type that a text is about. Those with the context "entry" have the
 * name of the type in them: of the blog our own, and of a store its label and plural. No
 * text may need "a" or "an" before it, because nobody knows which one fits.
 */
export const useTextsOf = (): ((type: string) => TypeTexts) => {
  const { t } = useTranslation()
  const { data } = useDefinitions()
  const { labelOf, pluralOf } = useDefinitionTexts("content_types")
  return (type) => {
    const context = textContextOf(type)
    if (!isStoreType(type)) {
      return { context }
    }
    const definition =
      type === POST || type === POST_CATEGORY
        ? undefined
        : data?.content_types.find((known) => known.type === type)
    return definition
      ? {
          context,
          entry: inSentence(labelOf(definition)),
          entries: inSentence(pluralOf(definition)),
        }
      : {
          context,
          // Of a type that is gone, or not known yet, "entry".
          entry: t("storefrontStudio.typeNames.one", { context: type }),
          entries: t("storefrontStudio.typeNames.several", { context: type }),
        }
  }
}

/** The same for what the editor or the list has open. */
export const useTypeTexts = (): TypeTexts =>
  useTextsOf()(useContext(EditedTypeContext))

/**
 * What an empty title and an empty address show. No address for a type that the store
 * adds, because we don't know what its entries are.
 */
export const useExamples = (): { title: string; address?: string } => {
  const { t } = useTranslation()
  const type = useContext(EditedTypeContext)
  const about = useTypeTexts()
  const isOurs = type === "page" || type === POST || type === POST_CATEGORY
  return {
    title: t("storefrontStudio.editor.titleExample", {
      ...about,
      context: isOurs ? type : about.context,
    }),
    address: isOurs
      ? t("storefrontStudio.editor.address.example", { context: type })
      : undefined,
  }
}
