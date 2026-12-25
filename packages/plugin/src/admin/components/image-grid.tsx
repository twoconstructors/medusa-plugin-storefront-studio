import { Skeleton } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import type { ListedImage } from "../lib/images"
import { asShown } from "../lib/use-page-title"

/** Images of the library, each with its name and how much it is used. */
export const ImageGrid = ({ images }: { images: ListedImage[] }) => {
  const { t } = useTranslation()
  return (
    <ul
      aria-label={t("storefrontStudio.media.images")}
      className="sfs-image-grid border-t"
    >
      {images.map((image) => (
        <li key={image.id} className="sfs-image">
          <ImageTile image={image} />
        </li>
      ))}
    </ul>
  )
}

const ImageTile = ({
  image: { url, name, alt, usage_count },
}: {
  image: ListedImage
}) => {
  const { t } = useTranslation()
  const shownName = asShown(name)
  return (
    <>
      <span className="sfs-image-frame bg-ui-bg-component shadow-elevation-card-rest rounded-lg">
        {/* An SVG runs no scripts in an `img`. */}
        <img src={url} alt={alt} loading="lazy" decoding="async" />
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
