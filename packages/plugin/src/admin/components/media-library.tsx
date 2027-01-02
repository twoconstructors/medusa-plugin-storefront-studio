import { ArrowUpTray } from "@medusajs/icons"
import { Button, clx, Container, Heading, Text } from "@medusajs/ui"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { useContentPermissions } from "../lib/api/content-permissions"
import {
  mediaUploads,
  useImages,
  useImageUploads,
  type ListedImage,
} from "../lib/api/images"
import { isRunning, type ChosenFile, type Upload } from "../lib/api/upload-queue"
import { useListQuery } from "../lib/hooks/use-list-query"
import { ActionButton } from "./action-button"
import { useFileDrop } from "./file-drop"
import { ImageLink } from "./image-grid"
import {
  ImageList,
  isLibraryEmpty,
  NoImagesText,
  useImageListOptions,
} from "./image-list"
import { ListBar } from "./list-bar"
import { UploadDrawer } from "./upload-drawer"

/** Of the button above the grid, or of the one in the middle without images. */
export const UPLOAD_BUTTON_ID = "sfs-upload-images"

export const MediaLibrary = () => {
  const { t } = useTranslation()
  const notToUpload = useContentPermissions("file").reasonNotTo("create")
  const { filters, orders, ...options } = useImageListOptions()
  const list = useListQuery({ filters, orders, ...options })
  const images = useImages(list.request)
  // Then there is nothing to search or sort.
  const isEmpty = isLibraryEmpty(list, images)

  const uploads = useImageUploads(mediaUploads)
  const [isUploading, setUploading] = useState(false)
  const openUploads = () => {
    // Those that ended while it was closed are in the grid.
    mediaUploads.clearDone()
    setUploading(true)
  }

  return (
    <Container className="p-0">
      <div className="sfs-list-header">
        <div>
          <Heading>{t("storefrontStudio.media.title")}</Heading>
          {!isEmpty && (
            <Text size="small" leading="compact" className="text-ui-fg-muted">
              {t("storefrontStudio.media.text")}
            </Text>
          )}
        </div>
        {!isEmpty && (
          <ActionButton
            id={UPLOAD_BUTTON_ID}
            variant="secondary"
            reason={notToUpload}
            onClick={openUploads}
          >
            {t("storefrontStudio.media.upload")}
          </ActionButton>
        )}
      </div>
      <UploadsNotice
        uploads={isUploading ? [] : uploads}
        onShow={openUploads}
      />
      {!isEmpty && <ListBar list={list} filters={filters} orders={orders} />}
      <ImageList
        list={list}
        images={images}
        empty={
          <NoImages
            notToUpload={notToUpload}
            onFiles={(files) => {
              openUploads()
              mediaUploads.add(files)
            }}
          />
        }
      >
        {(image) => <ImageLink image={image} />}
      </ImageList>
      {isUploading && (
        <UploadDrawer
          queue={mediaUploads}
          uploads={uploads}
          onClose={() => {
            setUploading(false)
            mediaUploads.clearDone()
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            document.getElementById(UPLOAD_BUTTON_ID)?.focus()
          }}
        />
      )}
    </Container>
  )
}

/** What goes on, or went wrong, while the drawer is closed. */
const UploadsNotice = ({
  uploads,
  onShow,
}: {
  uploads: readonly Upload<ListedImage>[]
  onShow: () => void
}) => {
  const { t } = useTranslation()
  const running = uploads.filter(isRunning).length
  const failed = uploads.filter(({ status }) => status === "failed").length
  const isShown = running + failed > 0

  return (
    <div
      className={clx(isShown && "sfs-uploads-notice bg-ui-bg-subtle border-t")}
    >
      <Text size="small" leading="compact" role="status">
        {[
          running > 0 &&
            t("storefrontStudio.uploads.running", { count: running }),
          failed > 0 &&
            t("storefrontStudio.uploads.notUploaded", { count: failed }),
        ]
          .filter(Boolean)
          .join(" ")}
      </Text>
      {isShown && (
        <Button
          type="button"
          size="small"
          variant="transparent"
          onClick={onShow}
        >
          {t("storefrontStudio.uploads.show")}
        </Button>
      )}
    </div>
  )
}

/** All of the box takes files. */
const NoImages = ({
  notToUpload,
  onFiles,
}: {
  /** Why the user may not, if they may not. */
  notToUpload: string | undefined
  onFiles: (files: ChosenFile[]) => void
}) => {
  const { t } = useTranslation()
  const { isOver, target, input, choose } = useFileDrop(
    (files) => {
      if (files.length > 0) {
        onFiles(files)
      }
    },
    { isOff: notToUpload !== undefined }
  )
  return (
    <div className="border-t p-6">
      <div
        {...target}
        data-over={isOver}
        className="sfs-drop sfs-no-pages sfs-no-images"
      >
        <NoImagesText
          text={notToUpload ?? t("storefrontStudio.media.empty.text")}
        />
        <ActionButton
          id={UPLOAD_BUTTON_ID}
          variant="secondary"
          reason={notToUpload}
          onClick={choose}
        >
          <ArrowUpTray aria-hidden />
          {t("storefrontStudio.media.upload")}
        </ActionButton>
        {input}
      </div>
    </div>
  )
}
