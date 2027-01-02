import { ArrowUpTray } from "@medusajs/icons"
import { Button, Drawer, Heading, Input } from "@medusajs/ui"
import {
  useContext,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ComponentProps,
} from "react"
import { useTranslation } from "react-i18next"
import { useFirstQuestion } from "../lib/hooks/first-question"
import { ImageSavedContext } from "../lib/image-saved"
import { useContentPermissions } from "../lib/api/content-permissions"
import {
  mediaUploads,
  useImages,
  useImageUploads,
  useSaveImage,
  type ListedImage,
} from "../lib/api/images"
import { useLanguages } from "../lib/api/languages"
import { withShortNames } from "../lib/texts/short-names"
import type { ChosenFile } from "../lib/api/upload-queue"
import { isMissing } from "../lib/api/errors"
import { useImageFailureText } from "../lib/texts/use-image-failure-text"
import { useDialogListQuery } from "../lib/hooks/use-list-query"
import { useOriginalText } from "../lib/texts/use-original-text"
import { asShown } from "../lib/texts/use-page-title"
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
  const { reasonNotTo } = useContentPermissions("file")
  const notToUpload = reasonNotTo("create")
  const notToSave = reasonNotTo("update")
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

  const { leaving, stay, goOn } = useFirstQuestion(isUnsaved, save.isPending)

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
  const takeFirst = useEffectEvent(() => {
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
  })
  // The queue is outside of React, and tells of an upload when it is done.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => takeFirst(), [uploads, awaited])
  useEffect(() => () => mediaUploads.clearDone(), [])
  const { isOver, target, input, choose: chooseFiles } = useFileDrop(upload, {
    isOff: notToUpload !== undefined,
  })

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
                <NoImagesText
                  text={notToUpload ?? t("storefrontStudio.media.picker.empty")}
                />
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
                hint={notToSave ?? t("storefrontStudio.media.picker.altHint")}
              >
                {(control) => (
                  <Input
                    {...control}
                    className="sfs-input"
                    autoComplete="off"
                    placeholder={t("storefrontStudio.media.image.altExample")}
                    readOnly={save.isPending || isGone || notToSave !== undefined}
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
          <ActionButton
            ref={uploadButton}
            variant="secondary"
            className="sfs-picker-upload"
            reason={notToUpload}
            onClick={chooseFiles}
          >
            <ArrowUpTray aria-hidden />
            {t("storefrontStudio.media.upload")}
          </ActionButton>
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
        {leaving && isUnsaved && !save.isPending && (
          <UnsavedPrompt
            kind="leave"
            text={unsaved}
            onCancel={stay}
            onConfirm={() => {
              // Closes the picker, and then the editor has its turn.
              leave()
              goOn()
            }}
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
