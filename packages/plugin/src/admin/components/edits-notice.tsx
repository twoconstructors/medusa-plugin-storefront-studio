import { ArrowDown } from "@medusajs/icons"
import { Button } from "@medusajs/ui"
import { useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import type { DefinitionDescription } from "../../definitions"
import { originalPath, partOf, type EditedContent } from "../lib/draft/draft-parts"
import type { Edit } from "../lib/draft/medusa-edits"
import { useFieldName } from "../lib/texts/use-field-name"
import { useOriginalText } from "../lib/texts/use-original-text"
import { EditChoice, type SettleEdit } from "./edit-choice"
import { OriginalText } from "./translation-fields"
import { toText } from "../lib/draft/to-text"

/** How many texts have to be settled that were edited in Medusa's own screen. */
export const EditsNotice = ({
  edits,
  languages,
  inert,
  onNext,
}: {
  /** Those of the language, or in the original all of them. None is settled. */
  edits: Edit[]
  /** The names of their languages, when those are not the one that is shown. */
  languages: string[]
  inert: boolean
  onNext: () => void
}) => {
  const { t } = useTranslation()
  const count = edits.length
  return (
    <Bar inert={inert}>
      <p>
        <span className="text-ui-fg-base font-medium">
          {languages.length > 0
            ? t("storefrontStudio.editor.edits.titleIn", {
                count,
                languages: languages.join(", "),
              })
            : t("storefrontStudio.editor.edits.title", { count })}
        </span>{" "}
        {t("storefrontStudio.editor.edits.choose", { count })}
      </p>
      <Button type="button" size="small" variant="secondary" onClick={onNext}>
        <ArrowDown aria-hidden />
        {t("storefrontStudio.editor.edits.next")}
      </Button>
    </Bar>
  )
}

/** When it is not known whether there are any. A publish would find out. */
export const UnknownEdits = ({
  inert,
  onRetry,
}: {
  inert: boolean
  onRetry: () => Promise<void>
}) => {
  const { t } = useTranslation()
  const [isReading, setReading] = useState(false)
  return (
    <Bar inert={inert}>
      <p>{t("storefrontStudio.editor.edits.unknown")}</p>
      <Button
        type="button"
        size="small"
        variant="secondary"
        isLoading={isReading}
        onClick={() => {
          setReading(true)
          void onRetry().finally(() => setReading(false))
        }}
      >
        {t("storefrontStudio.list.tryAgain")}
      </Button>
    </Bar>
  )
}

const Bar = ({ inert, children }: { inert: boolean; children: ReactNode }) => {
  const { t } = useTranslation()
  return (
    <section
      aria-label={t("storefrontStudio.editor.edits.label")}
      inert={inert}
      className="sfs-edits-notice bg-ui-bg-subtle txt-compact-small text-ui-fg-subtle rounded-lg border"
    >
      <span aria-hidden className="sfs-edits-bar" />
      <div className="sfs-notice-text flex flex-col items-start gap-y-2">
        {children}
      </div>
    </section>
  )
}

/**
 * The texts in languages that cannot be chosen, such as one that the store has
 * removed. They have no form of their own, but they stop a publish too.
 */
export const OtherEdits = ({
  edits,
  content,
  blockTypes,
  languageName,
  originalName,
  inert,
  onSettle,
}: {
  /** None is settled. */
  edits: Edit[]
  content: EditedContent
  blockTypes: DefinitionDescription[]
  languageName: (code: string) => string
  originalName: string | undefined
  inert: boolean
  onSettle: SettleEdit
}) => {
  const { t } = useTranslation()
  const originalText = useOriginalText(originalName)
  const nameOf = useFieldName(blockTypes, content)
  if (edits.length === 0) {
    return null
  }
  return (
    <section
      aria-labelledby="sfs-other-edits"
      inert={inert}
      className="sfs-other-edits"
    >
      <div>
        <h2 id="sfs-other-edits" className="txt-compact-small-plus">
          {t("storefrontStudio.editor.edits.others.title")}
        </h2>
        <p className="sfs-hint text-ui-fg-muted">
          {t("storefrontStudio.editor.edits.others.text")}
        </p>
      </div>
      {edits.map((edit) => {
        const { place, locale } = edit
        const path = originalPath(place.path)
        const kind = place.field?.kind ?? "text"
        const original = toText(partOf(content, path))
        return (
          <EditChoice
            key={place.path}
            label={`${nameOf({ name: path, ...place }).full} (${languageName(locale)})`}
            kind={kind}
            edit={edit}
            original={
              <OriginalText
                kind={kind}
                original={original}
                translation={undefined}
                originalText={originalText}
              />
            }
            originalLink={original}
            originalName={originalName}
            onSettle={onSettle}
          />
        )
      })}
    </section>
  )
}
