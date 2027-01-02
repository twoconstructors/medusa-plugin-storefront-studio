import {
  CheckCircle,
  ExclamationCircle,
  Spinner,
  XMark,
} from "@medusajs/icons"
import { FocusModal, IconButton, Kbd } from "@medusajs/ui"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import type { DraftState } from "../lib/draft/draft-store"
import type { Entry } from "../lib/api/entries"
import { ActionButton } from "./action-button"
import { markOf } from "../lib/schedule"
import { StatusMark } from "./status-mark"

export const PUBLISH_BUTTON_ID = "sfs-publish"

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

/** What a phone says after "Saved", in place of the mark. */
const visibilityOf = {
  draft: "notPublished",
  published: "published",
  changed: "changed",
} as const

/** What is edited, and how far it is: saved, and live. */
export const EditorState = ({
  title,
  state,
  reason,
  selectors,
  isPreparing,
  doneText,
  onPublish,
}: {
  title: string
  state: DraftState<Entry>
  /** The key of why it cannot be published, if it cannot. */
  reason: string | undefined
  /** Of the storefront in the preview, and of the language. */
  selectors: ReactNode
  /** Whether it was used, and what is not saved is saved first. */
  isPreparing: boolean
  /** What a publish has done, once it has. */
  doneText: string
  onPublish: () => void
}) => {
  const { t } = useTranslation()
  const { entry, progress } = state
  const { text, isError } = useProgress(state)
  const isSaved = entry && (progress === "saved" || progress === "live")
  const mark = entry ? markOf(entry) : "draft"
  const line =
    mark === "schedule_failed"
      ? t("storefrontStudio.status.schedule_failed")
      : mark === "scheduled"
        ? t(
            `storefrontStudio.schedule.${entry?.scheduled?.revision === entry?.draft.revision ? "line.scheduled" : "line.older"}`
          )
        : `${text}, ${t(`storefrontStudio.editor.progress.${visibilityOf[entry?.status ?? "draft"]}`)}`

  return (
    <>
      <div className="sfs-editor-title">
        <FocusModal.Title asChild>
          <h1 className="txt-compact-medium-plus sfs-cut">{title}</h1>
        </FocusModal.Title>
        <StatusMark mark={mark} />
        {/* On a phone, in place of the mark and of what is beside the button. */}
        <span
          role="status"
          className={`sfs-editor-line sfs-cut ${isError ? "sfs-error" : "text-ui-fg-muted"}`}
        >
          {isSaved ? line : text}
        </span>
      </div>
      <SaveProgress state={state} className="sfs-editor-progress" />
      {selectors}
      <PublishButton
        state={state}
        reason={reason}
        isPreparing={isPreparing}
        doneText={doneText}
        onPublish={onPublish}
      />
    </>
  )
}

/** Says whether the draft is saved. */
export const SaveProgress = ({
  state,
  className,
}: {
  state: DraftState<Entry>
  className: string
}) => {
  const { icon, text, isError } = useProgress(state)
  return (
    <span
      role="status"
      className={`${className} txt-compact-small ${isError ? "sfs-error" : "text-ui-fg-muted"}`}
    >
      {icon}
      {text}
    </span>
  )
}

/** Opens the summary, from which the draft is published. */
export const PublishButton = ({
  state: { progress },
  reason,
  isPreparing,
  doneText,
  onPublish,
}: Pick<
  Parameters<typeof EditorState>[0],
  "state" | "reason" | "isPreparing" | "doneText" | "onPublish"
>) => {
  const { t } = useTranslation()
  return (
    <>
      {/* The message on the screen is outside the editor, where nothing is read. */}
      <span aria-live="polite" className="sr-only">
        {progress === "live" && doneText}
      </span>
      <ActionButton
        id={PUBLISH_BUTTON_ID}
        className="sfs-publish"
        isBusy={
          isPreparing || progress === "publishing" || progress === "scheduling"
        }
        reason={reason && t(`storefrontStudio.editor.publish.reasons.${reason}`)}
        onClick={onPublish}
      >
        {t("storefrontStudio.editor.publish.action")}
      </ActionButton>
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
