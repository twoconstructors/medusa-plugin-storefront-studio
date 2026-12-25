import { ArrowUpTray } from "@medusajs/icons"
import { Button, clx, Container, Heading, Text } from "@medusajs/ui"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import {
  mediaUploads,
  useImages,
  useImageUploads,
  type ListedImage,
} from "../lib/images"
import { isRunning, type ChosenFile, type Upload } from "../lib/upload-queue"
import { useListQuery } from "../lib/use-list-query"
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
      <div className="flex items-center justify-between gap-x-4 px-6 py-4">
        <div>
          <Heading>{t("storefrontStudio.media.title")}</Heading>
          {!isEmpty && (
            <Text size="small" leading="compact" className="text-ui-fg-muted">
              {t("storefrontStudio.media.text")}
            </Text>
          )}
        </div>
        {!isEmpty && (
          <Button
            id={UPLOAD_BUTTON_ID}
            type="button"
            size="small"
            variant="secondary"
            className="shrink-0"
            onClick={openUploads}
          >
            {t("storefrontStudio.media.upload")}
          </Button>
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
const NoImages = ({ onFiles }: { onFiles: (files: ChosenFile[]) => void }) => {
  const { t } = useTranslation()
  const { isOver, target, input, choose } = useFileDrop((files) => {
    if (files.length > 0) {
      onFiles(files)
    }
  })
  return (
    <div className="border-t p-6">
      <div
        {...target}
        data-over={isOver}
        className="sfs-drop sfs-no-pages sfs-no-images"
      >
        <NoImagesText text={t("storefrontStudio.media.empty.text")} />
        <Button
          id={UPLOAD_BUTTON_ID}
          type="button"
          size="small"
          variant="secondary"
          onClick={choose}
        >
          <ArrowUpTray aria-hidden />
          {t("storefrontStudio.media.upload")}
        </Button>
        {input}
      </div>
    </div>
  )
}
