import { Photo } from "@medusajs/icons"
import { Text } from "@medusajs/ui"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { imageExtensions, imageTypes } from "../../images/formats"
import type { ListedImage, useImages } from "../lib/api/images"
import type { ListFilter, ListOrder, ListQuery } from "../lib/hooks/use-list-query"
import { ImageGrid, ImageGridLoading } from "./image-grid"
import {
  ListFailure,
  ListPagination,
  NoMatches,
  useLastPage,
} from "./list-parts"

/** What a list of images can be narrowed and sorted by, and how it starts. */
export const useImageListOptions = () => {
  const { t } = useTranslation()
  const orders: ListOrder[] = [
    { key: "name", label: t("storefrontStudio.media.name") },
    { key: "created_at", label: t("storefrontStudio.media.uploaded") },
  ]
  const filters: ListFilter[] = [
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
  return {
    filters,
    orders,
    defaultOrder: "-created_at",
    // Three rows of five.
    pageSize: 15,
  }
}

/** Whether there is no image at all, as far as it is known. */
export const isLibraryEmpty = (
  { isNarrowed }: ListQuery,
  { data, isPlaceholderData }: ReturnType<typeof useImages>
): boolean => data?.count === 0 && !isPlaceholderData && !isNarrowed

/** The images of a page of the library, or why there are none. */
export const ImageList = ({
  list,
  images,
  empty,
  children,
}: {
  list: ListQuery
  images: ReturnType<typeof useImages>
  /** For a library without any. */
  empty: ReactNode
  /** What each image is in: a link, or a button. */
  children: (image: ListedImage) => ReactNode
}) => {
  const { t } = useTranslation()
  const { data, isError, isFetching, isPlaceholderData } = images
  const { lastPage, isPastEnd } = useLastPage(list, images)

  if (!data && isError) {
    return (
      <ListFailure text={t("storefrontStudio.media.error")} failed={images} />
    )
  }
  // An empty list from before says nothing about the one that is on its way.
  const isUnknown = data?.count === 0 && isPlaceholderData
  if (!data || isUnknown || isPastEnd) {
    return <ImageGridLoading />
  }
  if (data.count === 0) {
    return list.isNarrowed ? <NoMatches /> : empty
  }
  return (
    <div aria-busy={isFetching}>
      <ImageGrid images={data.images}>{children}</ImageGrid>
      <div className="sfs-image-pages border-t">
        <ListPagination list={list} count={data.count} lastPage={lastPage} />
      </div>
    </div>
  )
}

export const NoImagesText = ({ text }: { text: string }) => {
  const { t } = useTranslation()
  return (
    <>
      <Photo aria-hidden className="text-ui-fg-muted" />
      <div className="flex flex-col">
        <h2 className="txt-compact-small-plus text-ui-fg-base">
          {t("storefrontStudio.media.empty.title")}
        </h2>
        <Text size="small" leading="compact" className="text-ui-fg-muted">
          {text}
        </Text>
      </div>
    </>
  )
}
