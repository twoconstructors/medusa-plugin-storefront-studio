import { Language } from "@medusajs/icons"
import { useTranslation } from "react-i18next"
import type { DefinitionDescription, FieldDescription } from "../../definitions"
import { useDefinitionTexts } from "../lib/texts/definitions"
import { inSentence } from "../lib/texts/use-content-error-text"
import { useWordList } from "../lib/texts/use-edited-at"

/** In the form of a language: which fields it does not have, and why. */
export const SameForAll = ({
  definition,
  fields,
}: {
  definition: DefinitionDescription
  fields: FieldDescription[]
}) => {
  const { t } = useTranslation()
  const { fieldLabelOf } = useDefinitionTexts("content_types")
  const listOf = useWordList()
  const same = fields.filter(
    ({ kind, translatable }) => !translatable && kind !== "list"
  )
  if (same.length === 0) {
    return null
  }
  const names = same.map((field, index) => {
    const label = fieldLabelOf(definition.type, field)
    return index === 0 ? label : inSentence(label)
  })
  return (
    <div className="sfs-same-for-all txt-compact-small bg-ui-bg-component text-ui-fg-muted rounded-lg">
      <Language aria-hidden className="shrink-0" />
      <p>
        {t("storefrontStudio.editor.translate.sameForAll", {
          fields: listOf(names),
          count: names.length,
        })}
        {same.some(({ kind }) => kind === "entries") &&
          ` ${t("storefrontStudio.editor.translate.categoryNames")}`}
      </p>
    </div>
  )
}
