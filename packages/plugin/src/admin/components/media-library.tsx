import { ArrowUpTray, Photo } from "@medusajs/icons"
import { Button, clx, Container, Heading, Text } from "@medusajs/ui"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { imageExtensions, imageTypes } from "../../images/formats"
import {
  mediaUploads,
  useImages,
  useImageUploads,
  type ListedImage,
} from "../lib/images"
import { isRunning, type ChosenFile, type Upload } from "../lib/upload-queue"
import {
  useListQuery,
  type ListFilter,
  type ListQuery,
} from "../lib/use-list-query"
import { useFileDrop } from "./file-drop"
import { ImageGrid, ImageGridLoading } from "./image-grid"
import { ListBar } from "./list-bar"
import {
  ListFailure,
  ListPagination,
  NoMatches,
  useLastPage,
} from "./list-parts"
import { UploadDrawer } from "./upload-drawer"

/** Of the button above the grid, or of the one in the middle without images. */
export const UPLOAD_BUTTON_ID = "sfs-upload-images"

export const MediaLibrary = () => {
  const { t } = useTranslation()
  const filters = useImageFilters()
  const orders = [
    { key: "name", label: t("storefrontStudio.media.name") },
    { key: "created_at", label: t("storefrontStudio.media.uploaded") },
  ]
  const list = useListQuery({
    filters,
    orders,
    defaultOrder: "-created_at",
    // Three rows of five.
    pageSize: 15,
  })
  const images = useImages(list.request)
  // Then there is nothing to search or sort.
  const isEmpty =
    images.data?.count === 0 && !images.isPlaceholderData && !list.isNarrowed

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
      <Images
        list={list}
        images={images}
        onFiles={(files) => {
          openUploads()
          mediaUploads.add(files)
        }}
      />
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

const useImageFilters = (): ListFilter[] => {
  const { t } = useTranslation()
  return [
    {
      key: "is_used",
      label: t("storefrontStudio.media.filters.use"),
      type: "select",
      isSingle: true,
      options: [
        { value: "true", label: t("storefrontStudio.media.filters.used") },
        { value: "false", label: t("storefrontStudio.media.unused") },
      ],
    },
    {
      key: "type",
      label: t("storefrontStudio.media.filters.type"),
      type: "select",
      options: imageTypes.map((type) => ({
        value: type,
        label: t(`storefrontStudio.media.types.${imageExtensions[type]}`),
      })),
    },
    {
      key: "created_at",
      label: t("storefrontStudio.media.uploaded"),
      type: "date",
    },
  ]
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

const Images = ({
  list,
  images,
  onFiles,
}: {
  list: ListQuery
  images: ReturnType<typeof useImages>
  onFiles: (files: ChosenFile[]) => void
}) => {
  const { data, isError, isFetching, isPlaceholderData } = images
  const { lastPage, isPastEnd } = useLastPage(list, images)

  if (!data && isError) {
    return <ListFailure text="storefrontStudio.media.error" failed={images} />
  }
  // An empty list from before says nothing about the one that is on its way.
  const isUnknown = data?.count === 0 && isPlaceholderData
  if (!data || isUnknown || isPastEnd) {
    return <ImageGridLoading />
  }
  if (data.count === 0) {
    return list.isNarrowed ? <NoMatches /> : <NoImages onFiles={onFiles} />
  }
  return (
    <div aria-busy={isFetching}>
      <ImageGrid images={data.images} />
      <div className="border-t">
        <ListPagination list={list} count={data.count} lastPage={lastPage} />
      </div>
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
        <Photo aria-hidden className="text-ui-fg-muted" />
        <div className="flex flex-col">
          <h2 className="txt-compact-small-plus text-ui-fg-base">
            {t("storefrontStudio.media.empty.title")}
          </h2>
          <Text size="small" leading="compact" className="text-ui-fg-muted">
            {t("storefrontStudio.media.empty.text")}
          </Text>
        </div>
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
