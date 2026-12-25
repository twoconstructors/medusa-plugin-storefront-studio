import { Badge, Button } from "@medusajs/ui"
import { useId, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import type { FieldKind } from "../../definitions"
import type { Edit } from "../lib/medusa-edits"
import { plainTextOf } from "../lib/plain-rich-text"
import { useOriginalText } from "../lib/use-original-text"
import { ActionButton } from "./action-button"

/** `draft` keeps the draft's text, and `live` takes the one from Medusa. */
export type SettleEdit = (edit: Edit, choice: "draft" | "live") => void

/**
 * In place of a field whose live text was edited in Medusa: that text and the
 * draft's, one of which has to be chosen before a publish.
 */
export const EditChoice = ({
  label,
  kind,
  edit,
  original,
  originalLink,
  originalName,
  onSettle,
}: {
  label: string
  kind: FieldKind
  edit: Edit
  /** What it translates, as a field shows that. */
  original: ReactNode
  /** Of a link, which is the same as the original's without a translation. */
  originalLink?: string
  originalName: string | undefined
  onSettle: SettleEdit
}) => {
  const { t } = useTranslation()
  const originalText = useOriginalText(originalName)
  const id = useId()
  const { draft, medusa, usable, published, place } = edit

  const plain = (text: string) =>
    kind === "rich_text" ? plainTextOf(text) : text
  const removed = t("storefrontStudio.editor.edits.removed")
  const noTranslation =
    kind !== "link"
      ? t("storefrontStudio.editor.edits.none")
      : originalLink
        ? originalText("same", { link: originalLink })
        : originalText("noLink")

  return (
    <div
      role="group"
      aria-labelledby={`${id}-label`}
      aria-describedby={`${id}-original`}
      className="sfs-field sfs-edit"
      data-path={place.path}
    >
      <div className="flex items-center justify-between gap-x-2">
        <span id={`${id}-label`} className="txt-compact-small-plus">
          {label}
        </span>
        <TwoVersions />
      </div>
      <span id={`${id}-original`} className="sfs-original text-ui-fg-muted">
        {original}
      </span>
      <Version
        title={t("storefrontStudio.editor.edits.draft")}
        text={plain(draft)}
        without={published === "" ? noTranslation : removed}
      >
        <Button
          type="button"
          size="small"
          variant="secondary"
          aria-label={t("storefrontStudio.editor.edits.keepLabel", { label })}
          onClick={() => onSettle(edit, "draft")}
        >
          {t("storefrontStudio.editor.edits.keep")}
        </Button>
      </Version>
      <Version
        title={t("storefrontStudio.editor.edits.live")}
        text={usable === "" ? "" : plain(medusa)}
        without={removed}
      >
        <ActionButton
          variant="secondary"
          aria-label={t("storefrontStudio.editor.edits.takeLabel", { label })}
          reason={
            usable === undefined
              ? t("storefrontStudio.editor.edits.broken")
              : undefined
          }
          onClick={() => onSettle(edit, "live")}
        >
          {t("storefrontStudio.editor.edits.take")}
        </ActionButton>
      </Version>
      {draft !== "" && plain(draft) === plain(medusa) && (
        <span className="sfs-hint text-ui-fg-muted">
          {t("storefrontStudio.editor.edits.reformatted")}
        </span>
      )}
    </div>
  )
}

const Version = ({
  title,
  text,
  without,
  children,
}: {
  title: string
  text: string
  /** What to say when there is no text. */
  without: string
  children: ReactNode
}) => (
  <div className="sfs-version">
    <span className="txt-compact-small-plus">{title}</span>
    <span
      className={`sfs-version-text txt-compact-small${text === "" ? " text-ui-fg-muted" : ""}`}
    >
      {text === "" ? without : text}
    </span>
    <div className="flex">{children}</div>
  </div>
)

/** The mark of a text that has to be settled, and of a closed block with one. */
export const TwoVersions = () => {
  const { t } = useTranslation()
  return (
    <Badge
      size="2xsmall"
      color="orange"
      className="sfs-translations-badge shrink-0"
    >
      {t("storefrontStudio.editor.edits.mark")}
    </Badge>
  )
}
