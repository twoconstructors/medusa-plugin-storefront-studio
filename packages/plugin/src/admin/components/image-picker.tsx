import { ArrowUpTray } from "@medusajs/icons"
import { Button, Drawer, Heading, Input } from "@medusajs/ui"
import {
  useContext,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
} from "react"
import { flushSync } from "react-dom"
import { useTranslation } from "react-i18next"
import { useBlocker } from "react-router-dom"
import { ImageSavedContext } from "../lib/image-saved"
import {
  mediaUploads,
  useImages,
  useImageUploads,
  useSaveImage,
  type ListedImage,
} from "../lib/images"
import { useLanguages } from "../lib/languages"
import { withShortNames } from "../lib/short-names"
import type { ChosenFile } from "../lib/upload-queue"
import { isMissing } from "../lib/use-error-text"
import { useImageFailureText } from "../lib/use-image-failure-text"
import { useDialogListQuery } from "../lib/use-list-query"
import { useOriginalText } from "../lib/use-original-text"
import { asShown } from "../lib/use-page-title"
import { ActionButton } from "./action-button"
import { AskPrompt } from "./ask-prompt"
import { useFileDrop } from "./file-drop"
import { focusField, FormField } from "./form-field"
import { ImageTile } from "./image-grid"
import {
  ImageList,
  isLibraryEmpty,
  NoImagesText,
  useImageListOptions,
} from "./image-list"
import { ListBar } from "./list-bar"
import { FocusedNotice } from "./notice"
import { UploadList } from "./upload-list"

/** What is saved while no image is chosen, which is nothing. */
const NO_IMAGE = { id: "", name: "", alt: "" }

/**
 * The library over an editor, to choose an image for a field, upload one and
 * change its alt text. That text has no draft: it is live once it is saved.
 */
export const ImagePicker = ({
  fieldId,
  current,
  isTranslating,
  onChoose,
  onClose,
}: {
  /** Of the button that opened it. */
  fieldId: string
  /** The image that the field has, if it exists. */
  current: ListedImage | undefined
  /** Whether it is for another language than the original. */
  isTranslating: boolean
  onChoose: (imageId: string) => void
  onClose: () => void
}) => {
  const { t } = useTranslation()
  const failureText = useImageFailureText()
  const onImageSaved = useContext(ImageSavedContext)
  const languages = useLanguages().data
  const originalText = useOriginalText(
    languages && withShortNames(languages).original?.name
  )
  const { filters, orders, ...options } = useImageListOptions()
  const list = useDialogListQuery({ filters, orders, ...options })
  const images = useImages(list.request)

  const [chosen, setChosen] = useState(current)
  if (!chosen && current) {
    // The field was still loading it when the library was opened.
    setChosen(current)
  }
  /** The alt text, once someone has typed there. */
  const [typed, setTyped] = useState<string>()
  const save = useSaveImage({ ...NO_IMAGE, ...chosen, translations: {} })
  const isGone = isMissing(save.error)
  // Without a change, too, when nobody knows what the last save has done.
  const isUnsaved =
    !isGone &&
    (save.isUnknown || (typed !== undefined && typed !== chosen?.alt))

  /** What waits for an answer, because it would drop the alt text. */
  const [asked, setAsked] = useState<{
    kind: "leave" | "choose"
    goOn: () => void
  }>()
  const unlessUnsaved = (kind: "leave" | "choose", goOn: () => void) => {
    if (save.isPending) {
      return
    }
    if (isUnsaved) {
      setAsked({ kind, goOn })
    } else {
      goOn()
    }
  }
  const unsaved = t(
    save.isUnknown
      ? "storefrontStudio.media.image.unsure"
      : "storefrontStudio.media.picker.unsaved"
  )
  /** What was saved, or may be, is live, so it is shown wherever the image is. */
  const showSaved = () => {
    save.refresh()
    onImageSaved()
  }
  const take = (image: ListedImage) => {
    if (save.isUnknown) {
      showSaved()
    }
    setAsked(undefined)
    setAwaited([])
    setTyped(undefined)
    setChosen(image)
    save.reset()
  }

  const uploads = useImageUploads(mediaUploads)
  /** Those of this field. The queue can have others, from the Media page. */
  const [added, setAdded] = useState<string[]>([])
  const own = uploads.filter(({ id }) => added.includes(id))
  /** Those of which the first one is to be chosen, unless someone does so. */
  const [awaited, setAwaited] = useState<string[]>([])
  const [uploaded, setUploaded] = useState("")
  const upload = (files: ChosenFile[]) => {
    if (files.length === 0) {
      return
    }
    const ids = mediaUploads.add(files)
    setAdded((added) => [...added, ...ids])
    setAwaited(isUnsaved ? [] : ids)
    // A new image is the first one then.
    list.reset()
  }
  useEffect(() => {
    // In the order of the files, and not of who is done first.
    const first = awaited
      .map((id) => own.find((upload) => upload.id === id))
      .find((upload) => upload && upload.status !== "failed")
    if (first?.status === "done") {
      take(first.image)
      setUploaded(
        t("storefrontStudio.media.picker.uploaded", {
          name: asShown(first.image.name),
        })
      )
    }
  }, [uploads, awaited])
  useEffect(() => () => mediaUploads.clearDone(), [])
  const { isOver, target, input, choose: chooseFiles } = useFileDrop(upload)

  const use = () => {
    if (!chosen || save.isPending || isGone) {
      return
    }
    if (!isUnsaved) {
      onChoose(chosen.id)
      return
    }
    save.mutate(
      { typed: { alt: typed }, locale: undefined },
      {
        onSuccess: () => {
          showSaved()
          onChoose(chosen.id)
        },
      }
    )
  }

  const uploadButton = useRef<HTMLButtonElement>(null)
  const isEmpty = isLibraryEmpty(list, images)
  useEffect(() => {
    if (isEmpty) {
      // The search, which had the focus, is gone.
      uploadButton.current?.focus()
    }
  }, [isEmpty])
  const leave = () => {
    if (save.isUnknown) {
      showSaved()
    }
    onClose()
  }
  /** Of the field. What is in it can be another button afterwards. */
  const [path] = useState(
    () =>
      document
        .getElementById(fieldId)
        ?.closest<HTMLElement>("[data-path]")?.dataset.path
  )

  return (
    <Drawer open onOpenChange={() => unlessUnsaved("leave", leave)}>
      <Drawer.Content
        className="sfs-side-drawer sfs-image-picker"
        aria-describedby={undefined}
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          if (event.currentTarget instanceof HTMLElement) {
            event.currentTarget
              .querySelector<HTMLElement>("input[type=search]")
              ?.focus()
          }
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          if (path !== undefined) {
            focusField(path)
          }
        }}
      >
        <Drawer.Header>
          <Drawer.Title asChild>
            <Heading level="h2">{t("storefrontStudio.media.picker.title")}</Heading>
          </Drawer.Title>
        </Drawer.Header>
        <Drawer.Body {...target} data-over={isOver} className="sfs-drawer-body">
          <p role="status" className="sr-only">
            {uploaded}
          </p>
          {own.some(({ status }) => status !== "done") && (
            <UploadList
              queue={mediaUploads}
              uploads={own}
              onLastGone={() => uploadButton.current?.focus()}
            />
          )}
          {!isEmpty && (
            <ListBar list={list} filters={filters} orders={orders} />
          )}
          <ImageList
            list={list}
            images={images}
            empty={
              <div className="sfs-drop sfs-no-pages sfs-no-images">
                <NoImagesText text={t("storefrontStudio.media.picker.empty")} />
              </div>
            }
          >
            {(image) => (
              <button
                type="button"
                aria-pressed={image.id === chosen?.id}
                className="sfs-image outline-hidden"
                onClick={() =>
                  image.id !== chosen?.id &&
                  unlessUnsaved("choose", () => take(image))
                }
              >
                <ImageTile image={image} />
              </button>
            )}
          </ImageList>
          {chosen && (
            <form
              // Or the browser's own undo would bring back another image's text.
              key={chosen.id}
              className="sfs-picker-text"
              noValidate
              onSubmit={(event) => {
                event.preventDefault()
                use()
              }}
            >
              {save.error && (
                <FocusedNotice key={save.submittedAt}>
                  {isGone
                    ? t("storefrontStudio.media.picker.deleted")
                    : failureText(save)}
                </FocusedNotice>
              )}
              <FormField
                label={
                  isTranslating
                    ? originalText("altText")
                    : t("storefrontStudio.media.image.alt")
                }
                error={undefined}
                hint={t("storefrontStudio.media.picker.altHint")}
              >
                {(control) => (
                  <Input
                    {...control}
                    className="sfs-input"
                    autoComplete="off"
                    placeholder={t("storefrontStudio.media.image.altExample")}
                    readOnly={save.isPending || isGone}
                    value={typed ?? chosen.alt}
                    onChange={(event) => {
                      setAwaited([])
                      setTyped(event.target.value)
                    }}
                  />
                )}
              </FormField>
            </form>
          )}
        </Drawer.Body>
        <Drawer.Footer>
          {input}
          <Button
            ref={uploadButton}
            type="button"
            size="small"
            variant="secondary"
            className="sfs-picker-upload"
            onClick={chooseFiles}
          >
            <ArrowUpTray aria-hidden />
            {t("storefrontStudio.media.upload")}
          </Button>
          <Button
            type="button"
            size="small"
            variant="secondary"
            disabled={save.isPending}
            onClick={() => unlessUnsaved("leave", leave)}
          >
            {t("storefrontStudio.dialog.cancel")}
          </Button>
          <ActionButton
            isLoading={save.isPending}
            reason={
              !chosen || isGone
                ? t("storefrontStudio.media.picker.noneChosen")
                : undefined
            }
            onClick={use}
          >
            {t("storefrontStudio.media.picker.use")}
          </ActionButton>
        </Drawer.Footer>
        {asked && (
          <UnsavedPrompt
            kind={asked.kind}
            text={unsaved}
            onCancel={() => setAsked(undefined)}
            onConfirm={asked.goOn}
          />
        )}
        {(isUnsaved || save.isPending) && (
          <BackGuard
            isSaving={save.isPending}
            text={unsaved}
            onLeave={leave}
          />
        )}
      </Drawer.Content>
    </Drawer>
  )
}

const UnsavedPrompt = ({
  kind,
  ...props
}: Pick<ComponentProps<typeof AskPrompt>, "text" | "onCancel" | "onConfirm"> & {
  kind: "leave" | "choose"
}) => {
  const { t } = useTranslation()
  const texts =
    kind === "choose"
      ? {
          title: t("storefrontStudio.media.picker.other.title"),
          action: t("storefrontStudio.media.picker.other.action"),
        }
      : {
          title: t("storefrontStudio.editor.leave.title"),
          action: t("storefrontStudio.editor.leave.leave"),
        }
  return (
    <AskPrompt
      {...props}
      {...texts}
      cancel={t("storefrontStudio.editor.leave.stay")}
    />
  )
}

/**
 * Asks before the browser's own ways out drop what is not saved. Every other way
 * is under the drawer, and a new page only gets its address. Render it only while
 * there is something to lose: it takes the place of the editor's own guard, as
 * React Router asks only the one that came last.
 */
const BackGuard = ({
  isSaving,
  text,
  onLeave,
}: {
  isSaving: boolean
  text: string
  /** Has to close the picker, for the editor's guard to have its turn. */
  onLeave: () => void
}) => {
  const blocker = useBlocker(
    ({ currentLocation, nextLocation, historyAction }) =>
      historyAction === "POP" &&
      nextLocation.pathname !== currentLocation.pathname
  )
  useEffect(() => {
    const ask = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener("beforeunload", ask)
    return () => window.removeEventListener("beforeunload", ask)
  }, [])
  return (
    blocker.state === "blocked" &&
    !isSaving && (
      <UnsavedPrompt
        kind="leave"
        text={text}
        onCancel={blocker.reset}
        onConfirm={() => {
          // The browser goes only after this, and then the page is asked about.
          blocker.proceed()
          flushSync(onLeave)
        }}
      />
    )
  )
}
