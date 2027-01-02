import { Skeleton } from "@medusajs/ui"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { Link, useLocation } from "react-router-dom"
import type { ListedImage } from "../lib/api/images"
import { MEDIA_PATH } from "../lib/sections"
import { asShown } from "../lib/texts/use-page-title"

/** To find an image again after its drawer, also when the list was loaded again. */
export const imageLinkId = (imageId: string) => `sfs-image-${imageId}`

export const ImageGrid = ({
  images,
  children,
}: {
  images: ListedImage[]
  children: (image: ListedImage) => ReactNode
}) => {
  const { t } = useTranslation()
  return (
    <ul
      aria-label={t("storefrontStudio.media.images")}
      className="sfs-image-grid border-t"
    >
      {images.map((image) => (
        <li key={image.id}>{children(image)}</li>
      ))}
    </ul>
  )
}

/**
 * An image of the library that opens over the list, whose search and filters go
 * along for the way back.
 */
export const ImageLink = ({ image }: { image: ListedImage }) => {
  const { search } = useLocation()
  return (
    <Link
      id={imageLinkId(image.id)}
      to={{ pathname: `${MEDIA_PATH}/${image.id}`, search }}
      className="sfs-image outline-hidden"
    >
      <ImageTile image={image} />
    </Link>
  )
}

/** With its name and how much it is used. */
export const ImageTile = ({
  image: { url, name, alt, usage_count },
}: {
  image: ListedImage
}) => {
  const { t } = useTranslation()
  const shownName = asShown(name)
  return (
    <>
      <span className="sfs-image-frame bg-ui-bg-component shadow-elevation-card-rest rounded-lg">
        {/* An SVG runs no scripts in an `img`. A dragged image is a file to a
            browser, so a slip of the mouse in the picker would upload a copy. */}
        <img
          src={url}
          alt={alt}
          loading="lazy"
          decoding="async"
          draggable={false}
        />
      </span>
      <span className="sfs-image-text">
        <span
          title={shownName}
          className="sfs-cut txt-compact-small-plus text-ui-fg-base"
        >
          {shownName}
        </span>
        <span className="sfs-hint text-ui-fg-muted">
          {usage_count > 0
            ? t("storefrontStudio.media.used", { count: usage_count })
            : t("storefrontStudio.media.unused")}
        </span>
      </span>
    </>
  )
}

export const ImageGridLoading = () => {
  const { t } = useTranslation()
  return (
    <div role="status" className="sfs-image-grid border-t">
      <span className="sr-only">{t("storefrontStudio.media.loading")}</span>
      {Array.from({ length: 5 }, (_, index) => (
        <Skeleton key={index} className="sfs-image-frame" />
      ))}
    </div>
  )
}
