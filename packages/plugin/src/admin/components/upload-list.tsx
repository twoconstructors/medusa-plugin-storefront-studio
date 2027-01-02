import {
  CheckCircleSolid,
  ExclamationCircle,
  Photo,
  XMark,
} from "@medusajs/icons"
import { Button, IconButton } from "@medusajs/ui"
import { useRef } from "react"
import { useTranslation } from "react-i18next"
import type { ImageUploads, ListedImage } from "../lib/api/images"
import {
  canSendAgain,
  isRunning,
  type Upload,
  type UploadFailure,
} from "../lib/api/upload-queue"
import { toLocale } from "../lib/texts/use-edited-at"
import { useCodeText } from "../lib/texts/use-error-text"
import { asShown } from "../lib/texts/use-page-title"

type ImageUpload = Upload<ListedImage>

/** The files that are sent, each with how far it is and what can be done. */
export const UploadList = ({
  queue,
  uploads,
  onLastGone,
}: {
  queue: ImageUploads
  uploads: readonly ImageUpload[]
  /** Moves the focus, which was on a row that is gone, when no other is left. */
  onLastGone: () => void
}) => {
  const { t } = useTranslation()
  const list = useRef<HTMLUListElement>(null)
  const added = uploads.filter(({ status }) => status === "done").length
  // A file that can never be added is not waited for.
  const count = uploads.filter(
    (upload) => upload.status !== "failed" || canSendAgain(upload.failure)
  ).length

  /** Before the row goes, because the keyboard would lose its place with it. */
  const focusNext = (id: string) => {
    const buttons = [
      ...(list.current?.querySelectorAll<HTMLElement>("[data-ends]") ?? []),
    ]
    const index = buttons.findIndex(({ dataset }) => dataset.ends === id)
    const next = buttons[index + 1] ?? buttons[index - 1]
    if (next) {
      next.focus()
    } else {
      onLastGone()
    }
  }

  return (
    <div className="flex flex-col gap-y-2">
      <p role="status" className="txt-compact-small-plus text-ui-fg-base">
        {uploads.length > 0 &&
          (count > 0
            ? t("storefrontStudio.uploads.added", { added, count })
            : t("storefrontStudio.uploads.noneAdded"))}
      </p>
      {uploads.length > 0 && (
        <ul
          ref={list}
          className="sfs-uploads shadow-elevation-card-rest rounded-lg"
        >
          {uploads.map((upload) => (
            <UploadRow
              key={upload.id}
              upload={upload}
              onCancel={() => {
                // One that is being stored stays until it is deleted.
                if (
                  upload.status === "waiting" ||
                  upload.status === "sending"
                ) {
                  focusNext(upload.id)
                }
                queue.cancel(upload.id)
              }}
              onDismiss={() => {
                focusNext(upload.id)
                queue.dismiss(upload.id)
              }}
              onSendAgain={() => queue.sendAgain(upload.id)}
            />
          ))}
        </ul>
      )}
    </div>
  )
}

const UploadRow = ({
  upload,
  onCancel,
  onDismiss,
  onSendAgain,
}: {
  upload: ImageUpload
  onCancel: () => void
  onDismiss: () => void
  onSendAgain: () => void
}) => {
  const { t } = useTranslation()
  const failureText = useUploadFailureText()
  const end = useRef<HTMLButtonElement>(null)
  const name = asShown(upload.file.name)

  return (
    <li aria-label={name} className="sfs-upload">
      {upload.status === "done" ? (
        <CheckCircleSolid aria-hidden className="sfs-upload-done" />
      ) : upload.status === "failed" ? (
        <ExclamationCircle aria-hidden className="sfs-error" />
      ) : (
        <Photo aria-hidden className="text-ui-fg-muted" />
      )}
      <div className="sfs-upload-text">
        <span
          title={name}
          className="sfs-cut txt-compact-small-plus text-ui-fg-base"
        >
          {name}
        </span>
        {upload.status === "failed" ? (
          <span className="sfs-hint sfs-error">
            {failureText(upload.failure, upload.file)}
          </span>
        ) : (
          <UploadProgress name={name} upload={upload} />
        )}
        {upload.status === "failed" && canSendAgain(upload.failure) && (
          <Button
            type="button"
            size="small"
            variant="secondary"
            className="sfs-upload-again"
            aria-label={t("storefrontStudio.uploads.sendAgainLabel", { name })}
            onClick={() => {
              // This button goes, and the other one of the row stays.
              end.current?.focus()
              onSendAgain()
            }}
          >
            {t("storefrontStudio.uploads.sendAgain")}
          </Button>
        )}
      </div>
      {upload.status !== "done" && (
        <IconButton
          ref={end}
          type="button"
          size="small"
          variant="transparent"
          className="text-ui-fg-muted"
          data-ends={upload.id}
          aria-disabled={upload.status === "cancelling"}
          aria-label={t(
            `storefrontStudio.uploads.${isRunning(upload) ? "cancel" : "dismiss"}`,
            { name }
          )}
          onClick={isRunning(upload) ? onCancel : onDismiss}
        >
          <XMark />
        </IconButton>
      )}
    </li>
  )
}

const UploadProgress = ({
  name,
  upload,
}: {
  name: string
  upload: ImageUpload
}) => {
  const { t, i18n } = useTranslation()
  if (upload.status !== "sending") {
    return (
      <span className="sfs-hint text-ui-fg-muted">
        {t(`storefrontStudio.uploads.status.${upload.status}`)}
      </span>
    )
  }
  const percent = new Intl.NumberFormat(toLocale(i18n.language), {
    style: "percent",
  }).format(upload.sent)
  return (
    <>
      <div
        role="progressbar"
        aria-label={name}
        aria-valuenow={Math.round(upload.sent * 100)}
        aria-valuetext={percent}
        className="sfs-translation-bar"
      >
        <div style={{ width: `${upload.sent * 100}%` }} />
      </div>
      <span aria-hidden className="sfs-hint text-ui-fg-muted">
        {percent}
      </span>
    </>
  )
}

/** Why an image is not in the library, or may not be, and what to do about it. */
const useUploadFailureText = () => {
  const { t } = useTranslation()
  const codeText = useCodeText()
  return (failure: UploadFailure, { type }: File): string => {
    if (failure.reason === "refused") {
      const { error } = failure
      // The browser's guess chooses only the words. The server has refused it.
      const isOtherFile =
        error.code === "unsupported_image" &&
        type !== "" &&
        !type.startsWith("image/")
      return t("storefrontStudio.uploads.failure.refused", {
        reason: isOtherFile
          ? t("storefrontStudio.uploads.failure.no_image")
          : codeText(error) || t("storefrontStudio.errors.unknown"),
      })
    }
    const key =
      failure.reason === "no_answer" && failure.mayBeStored
        ? "may_be_stored"
        : failure.reason
    return t(`storefrontStudio.uploads.failure.${key}`)
  }
}
