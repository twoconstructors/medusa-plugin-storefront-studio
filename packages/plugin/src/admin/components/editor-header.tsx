import {
  CheckCircle,
  ExclamationCircle,
  Spinner,
  XMark,
} from "@medusajs/icons"
import { Button, FocusModal, IconButton, Kbd, Tooltip } from "@medusajs/ui"
import { useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import type { DraftState } from "../lib/draft-store"
import type { Entry } from "../lib/entries"
import { StatusMark } from "./status-mark"

export const PUBLISH_BUTTON_ID = "sfs-publish"
const PUBLISH_REASON_ID = "sfs-publish-reason"

/**
 * The bar at the top. It is not the `Header` of `FocusModal`, whose button to
 * close is only called "Close", as are others here.
 */
export const EditorHeader = ({ children }: { children: ReactNode }) => {
  const { t } = useTranslation()
  return (
    <div className="sfs-editor-header bg-ui-bg-base border-b">
      <FocusModal.Close asChild>
        <IconButton
          type="button"
          size="small"
          variant="transparent"
          className="sfs-editor-close text-ui-fg-muted"
          aria-label={t("storefrontStudio.editor.close")}
        >
          <XMark />
        </IconButton>
      </FocusModal.Close>
      <Kbd className="sfs-editor-esc">
        {t("storefrontStudio.editor.closeKey")}
      </Kbd>
      {children}
    </div>
  )
}

/** What is edited, and how far it is: saved, and live. */
export const EditorState = ({
  title,
  state,
  reason,
  selector,
  onPublish,
}: {
  title: string
  state: DraftState<Entry>
  /** The key of why it cannot be published, if it cannot. */
  reason: string | undefined
  /** Of the storefront in the preview. */
  selector: ReactNode
  onPublish: () => void
}) => {
  const { t } = useTranslation()
  const { entry, progress } = state
  const { icon, text, isError } = useProgress(state)
  const isSaved = entry && (progress === "saved" || progress === "live")
  const visibility = entry?.status === "published" ? "published" : "notPublished"

  return (
    <>
      <div className="sfs-editor-title">
        <FocusModal.Title asChild>
          <h1 className="txt-compact-medium-plus sfs-cut">{title}</h1>
        </FocusModal.Title>
        <StatusMark status={entry?.status ?? "draft"} />
        {/* On a phone, in place of the mark and of what is beside the button. */}
        <span
          role="status"
          className={`sfs-editor-line sfs-cut ${isError ? "sfs-error" : "text-ui-fg-muted"}`}
        >
          {isSaved
            ? `${text}, ${t(`storefrontStudio.editor.progress.${visibility}`)}`
            : text}
        </span>
      </div>
      {selector}
      <span
        role="status"
        className={`sfs-editor-progress txt-compact-small ${isError ? "sfs-error" : "text-ui-fg-muted"}`}
      >
        {icon}
        {text}
      </span>
      {/* The message on the screen is outside the editor, where nothing is read. */}
      <span aria-live="polite" className="sr-only">
        {progress === "live" &&
          t("storefrontStudio.editor.publish.done", { title })}
      </span>
      <PublishButton
        isPublishing={progress === "publishing"}
        reason={reason && t(`storefrontStudio.editor.publish.reasons.${reason}`)}
        onPublish={onPublish}
      />
    </>
  )
}

/** Whether all that is on the screen is saved. */
function useProgress({ entry, progress }: DraftState<Entry>) {
  const { t } = useTranslation()
  if (!entry && progress === "saved") {
    return {
      icon: <ExclamationCircle aria-hidden />,
      text: t("storefrontStudio.editor.progress.untouched"),
    }
  }
  const isError = progress === "failed" || progress === "incomplete"
  const isDone = progress === "saved" || progress === "live"
  return {
    icon: isError ? (
      <ExclamationCircle aria-hidden />
    ) : isDone ? (
      <CheckCircle aria-hidden />
    ) : (
      <Spinner aria-hidden className="animate-spin" />
    ),
    // That it is live is told by a message of its own.
    text: t(
      `storefrontStudio.editor.progress.${isDone ? "saved" : progress}`
    ),
    isError,
  }
}

/**
 * It stays a button that has the focus, also when it cannot be used. The reason
 * is shown beside it to a mouse and to the keyboard, and to a finger that tries.
 */
const PublishButton = ({
  isPublishing,
  reason,
  onPublish,
}: {
  isPublishing: boolean
  reason: string | undefined
  onPublish: () => void
}) => {
  const { t } = useTranslation()
  const [isShown, setShown] = useState(false)
  const isDisabled = isPublishing || reason !== undefined

  return (
    <>
      <Tooltip
        side="bottom"
        content={reason}
        open={isShown && reason !== undefined}
        onOpenChange={(isOpen) => setShown(isOpen && reason !== undefined)}
      >
        <Button
          type="button"
          id={PUBLISH_BUTTON_ID}
          size="small"
          className="sfs-publish shrink-0"
          aria-disabled={isDisabled}
          // While it is shown, the tooltip adds its own text.
          aria-describedby={
            reason === undefined || isShown ? undefined : PUBLISH_REASON_ID
          }
          onClick={(event) => {
            if (reason !== undefined) {
              // Or the click would hide it again.
              event.preventDefault()
              setShown(true)
            } else if (!isPublishing) {
              onPublish()
            }
          }}
        >
          {t("storefrontStudio.editor.publish.action")}
        </Button>
      </Tooltip>
      <span id={PUBLISH_REASON_ID} className="sr-only">
        {reason}
      </span>
    </>
  )
}
