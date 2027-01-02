import { ExclamationCircle, Photo, Trash } from "@medusajs/icons"
import { Button, clx, IconButton, Skeleton } from "@medusajs/ui"
import { useEffect, useEffectEvent, useRef, useState } from "react"
import { flushSync } from "react-dom"
import { useTranslation } from "react-i18next"
import { useNamedImage } from "../lib/api/images"
import { plainTextOf } from "../lib/draft/plain-rich-text"
import { isImageId } from "../lib/references"
import { isMissing } from "../lib/texts/use-error-text"
import { asShown } from "../lib/texts/use-page-title"
import type { ControlProps } from "./form-field"
import { ImagePicker } from "./image-picker"

/**
 * An image of the library in a form, with a way to choose another one and to
 * take it out. In a language it can be the original's, and then only be changed.
 */
export const ImageField = ({
  id,
  "aria-invalid": isInvalid,
  "aria-describedby": describedBy,
  label,
  value,
  same,
  isPlain = false,
  hint,
  locale,
  onChange,
  onPicking,
}: ControlProps & {
  label: string
  /** The id of the image, or `""`. There may be no such image. */
  value: string
  /** Says that it is the original's. Missing for one of its own. */
  same?: string
  /** With `same`: one line that says so, in place of the card with the picture. */
  isPlain?: boolean
  /** What it is for, in place of its alt text. */
  hint?: string
  /** The language that the form is in. Missing for the original. */
  locale?: string
  onChange: (value: string) => void
  /** While the library is open, the field has to stay. */
  onPicking?: (isPicking: boolean) => void
}) => {
  const { t } = useTranslation()
  const [isPicking, setPicking] = useState(false)
  const pick = (isPicking: boolean) => {
    setPicking(isPicking)
    onPicking?.(isPicking)
  }
  const { data, error, isFetching, refetch } = useNamedImage(value)
  const isGone = isMissing(error)
  const image = isGone ? undefined : data
  const hasFailed = error !== null && !isGone && !image
  const textId = `${id}-image`

  const retryButton = useRef<HTMLButtonElement>(null)
  const isRetrying = useRef(false)
  useEffect(() => {
    if (isFetching || !isRetrying.current) {
      return
    }
    isRetrying.current = false
    const target = retryButton.current ?? document.getElementById(id)
    // A browser takes the focus from a button that loads, and the editor's dialog can
    // have it since. Not from elsewhere.
    if (!document.activeElement || document.activeElement.contains(target)) {
      target?.focus()
    }
  }, [isFetching, id])

  const readAgain = useEffectEvent(() => {
    if (value !== "") {
      void refetch()
    }
  })
  useEffect(() => {
    // The server can know better, such as of one that was deleted meanwhile.
    if (isInvalid) {
      readAgain()
    }
  }, [isInvalid])

  const alt = image && ((locale && image.translations[locale]) || image.alt)
  const altText = image && (
    <>
      <span className="sfs-wide-text">
        {alt
          ? t("storefrontStudio.editor.image.alt", { text: alt })
          : t("storefrontStudio.editor.image.noAlt")}
      </span>
      <span className="sfs-phone-text">
        {t(
          alt
            ? "storefrontStudio.editor.image.hasAlt"
            : "storefrontStudio.editor.image.noAlt"
        )}
      </span>
    </>
  )
  /** The text that the field has from when it was one for a text. */
  const text = isGone && !isImageId(value) ? plainTextOf(value) : undefined
  const name = image
    ? asShown(image.name)
    : isGone
      ? (text ?? t("storefrontStudio.editor.image.missing"))
      : hasFailed && t("storefrontStudio.editor.image.failed")

  return (
    <>
      {value === "" ? (
        <button
          id={id}
          type="button"
          data-control
          aria-describedby={describedBy}
          aria-label={t("storefrontStudio.editor.image.addLabel", { label })}
          data-invalid={isInvalid}
          className="sfs-add-image txt-compact-small transition-fg outline-hidden focus-visible:shadow-borders-focus"
          onClick={() => pick(true)}
        >
          <Photo aria-hidden className="text-ui-fg-muted" />
          {t("storefrontStudio.editor.image.add")}
        </button>
      ) : (
        <div
          className={
            isPlain && same !== undefined ? "sfs-plain-image" : "sfs-image-card"
          }
          data-invalid={isInvalid}
        >
          {!(isPlain && same !== undefined) && (
            <ImagePicture url={image?.url} isLoading={!name} />
          )}
          <div id={textId} className="sfs-image-text">
            {name ? (
              <>
                <span
                  title={image && name}
                  // A name can be of any length. What is wrong is said in full.
                  className={clx(
                    image && "sfs-cut",
                    "txt-compact-small-plus text-ui-fg-base"
                  )}
                >
                  {name}
                </span>
                <span
                  // The whole of it, where two lines are not enough.
                  title={same === undefined && !hint ? alt : undefined}
                  className="sfs-image-line sfs-hint text-ui-fg-muted"
                >
                  {same ??
                    (text !== undefined
                      ? t("storefrontStudio.editor.image.noImage")
                      : isGone
                        ? t("storefrontStudio.media.image.missing.text")
                        : (hint ?? altText))}
                </span>
              </>
            ) : (
              <span className="sr-only">
                {t("storefrontStudio.media.image.loading")}
              </span>
            )}
          </div>
          {hasFailed && (
            <Button
              ref={retryButton}
              type="button"
              size="small"
              variant="transparent"
              className="shrink-0"
              isLoading={isFetching}
              onClick={() => {
                isRetrying.current = true
                void refetch()
              }}
            >
              {t("storefrontStudio.list.tryAgain")}
            </Button>
          )}
          <Button
            id={id}
            type="button"
            size="small"
            variant="secondary"
            className="shrink-0"
            data-control
            aria-label={
              same === undefined
                ? t("storefrontStudio.editor.image.replaceLabel", { label })
                : t("storefrontStudio.editor.translate.changeLabel", { label })
            }
            aria-describedby={[textId, describedBy].filter(Boolean).join(" ")}
            onClick={() => pick(true)}
          >
            {t(
              same === undefined
                ? "storefrontStudio.editor.image.replace"
                : "storefrontStudio.editor.translate.change"
            )}
          </Button>
          {same === undefined && (
            <IconButton
              type="button"
              size="small"
              variant="transparent"
              className="sfs-image-bin shrink-0 text-ui-fg-muted"
              aria-label={t("storefrontStudio.editor.image.removeLabel", {
                label,
              })}
              onClick={() => {
                // What takes its place has to be there to get the focus.
                flushSync(() => onChange(""))
                document.getElementById(id)?.focus()
              }}
            >
              <Trash />
            </IconButton>
          )}
        </div>
      )}
      {isPicking && (
        <ImagePicker
          fieldId={id}
          current={image}
          isTranslating={locale !== undefined}
          onChoose={(chosen) => {
            pick(false)
            // The same one as in the original would no longer follow it.
            if (chosen !== value) {
              onChange(chosen)
            }
          }}
          onClose={() => pick(false)}
        />
      )}
    </>
  )
}

/** A small picture beside the name of an image, or a sign that there is none. */
export const ImagePicture = ({
  url,
  isLoading = false,
}: {
  url: string | undefined
  isLoading?: boolean
}) => {
  if (isLoading) {
    return <Skeleton className="sfs-image-picture" />
  }
  return (
    <span className="sfs-image-picture bg-ui-bg-component-hover">
      {url === undefined ? (
        <ExclamationCircle aria-hidden className="text-ui-fg-muted" />
      ) : (
        // Its name is beside it.
        <img src={url} alt="" decoding="async" />
      )}
    </span>
  )
}
