import { Badge, Button } from "@medusajs/ui"
import { useId, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import type { FieldKind } from "../../definitions"
import { useImageNames } from "../lib/api/images"
import { useLinkTargets } from "../lib/api/link-targets"
import type { Edit } from "../lib/draft/medusa-edits"
import { plainTextOf } from "../lib/draft/plain-rich-text"
import { useOriginalText } from "../lib/texts/use-original-text"
import { ActionButton } from "./action-button"
import { ImagePicture } from "./image-field"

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
  originalLink = "",
  originalName,
  onSettle,
}: {
  label: string
  kind: FieldKind
  edit: Edit
  /** What it translates, as a field shows that. */
  original: ReactNode
  /** Of a link or an image, which are the original's without a translation. */
  originalLink?: string
  originalName: string | undefined
  onSettle: SettleEdit
}) => {
  const { t } = useTranslation()
  const originalText = useOriginalText(originalName)
  const id = useId()
  const { draft, medusa, usable, published, place } = edit

  const isImage = kind === "image"
  const images = useImageNames(isImage ? [draft, medusa, originalLink] : [])
  const links = useLinkTargets(
    kind === "link" ? [draft, medusa, originalLink] : []
  )
  const plain = (text: string) =>
    kind === "rich_text"
      ? plainTextOf(text)
      : isImage && text !== ""
        ? images.textOf(text)
        : kind === "link"
          ? links.textOf(text)
          : text
  const removed = t("storefrontStudio.editor.edits.removed")
  let noTranslation = t("storefrontStudio.editor.edits.none")
  if (kind === "link" || isImage) {
    noTranslation = originalLink
      ? originalText("same", { link: plain(originalLink) })
      : originalText(isImage ? "noImage" : "noLink")
  }
  const pictureOf = (id: string) =>
    isImage &&
    id !== "" && (
      <ImagePicture
        url={images.urlOf(id)}
        isLoading={images.isLoading(id)}
      />
    )
  /** Why Medusa's cannot be taken, if it cannot. */
  let broken: string | undefined
  if (isImage && images.isGone(medusa)) {
    broken = "brokenImage"
  } else if (usable === undefined) {
    broken = "broken"
  }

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
        picture={pictureOf(draft)}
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
        picture={pictureOf(medusa)}
      >
        <ActionButton
          variant="secondary"
          aria-label={t(
            `storefrontStudio.editor.edits.${isImage ? "takeImageLabel" : "takeLabel"}`,
            { label }
          )}
          reason={broken && t(`storefrontStudio.editor.edits.${broken}`)}
          onClick={() => onSettle(edit, "live")}
        >
          {t(`storefrontStudio.editor.edits.${isImage ? "takeImage" : "take"}`)}
        </ActionButton>
      </Version>
      {draft !== "" && !isImage && plain(draft) === plain(medusa) && (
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
  picture,
  children,
}: {
  title: string
  text: string
  /** Of an image. */
  picture?: ReactNode
  /** What to say when there is no text. */
  without: string
  children: ReactNode
}) => (
  <div className="sfs-version">
    <span className="txt-compact-small-plus">{title}</span>
    <div className="sfs-version-value">
      {picture}
      <span
        className={`sfs-version-text txt-compact-small${text === "" ? " text-ui-fg-muted" : ""}`}
      >
        {text === "" ? without : text}
      </span>
    </div>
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
