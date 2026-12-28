import { toast } from "@medusajs/ui"
import { useRef } from "react"
import { useTranslation } from "react-i18next"
import { describesProduct } from "../lib/edited-type"
import { deleteUnusedImage, type OpenedImage } from "../lib/images"
import { asShown, usePageTitle } from "../lib/use-page-title"
import { ConfirmDialog } from "./confirm-dialog"

/** Asks before an image is deleted, and names the entries that could miss it. */
export const DeleteImageDialog = ({
  image: { id, name: storedName, earlier_versions },
  onDeleted,
  onClose,
  onCloseAutoFocus,
}: {
  image: OpenedImage
  onDeleted: () => void
  /** `isRefused` when someone has started to use the image. */
  onClose: (isRefused: boolean) => void
  onCloseAutoFocus: (event: Event) => void
}) => {
  const { t } = useTranslation()
  const name = asShown(storedName)
  const result = useRef<Awaited<ReturnType<typeof deleteUnusedImage>>>(undefined)

  return (
    <ConfirmDialog
      title={t("storefrontStudio.media.image.confirmDelete.title", { name })}
      description={
        <>
          <p>{t("storefrontStudio.media.image.confirmDelete.text")}</p>
          {earlier_versions.length > 0 && (
            <EarlierVersions entries={earlier_versions} />
          )}
        </>
      }
      action={t("storefrontStudio.media.image.delete")}
      isDangerous
      change={async () => {
        result.current = await deleteUnusedImage(id)
      }}
      onDone={() => {
        if (result.current === "deleted") {
          toast.success(
            t("storefrontStudio.media.image.confirmDelete.done", { name })
          )
        }
      }}
      onClose={() => {
        if (result.current === "deleted") {
          onDeleted()
        } else {
          onClose(result.current === "in_use")
        }
      }}
      onCloseAutoFocus={onCloseAutoFocus}
    />
  )
}

const EarlierVersions = ({
  entries,
}: {
  entries: OpenedImage["earlier_versions"]
}) => {
  const { t } = useTranslation()
  const pageTitle = usePageTitle()
  const titles = entries.map(({ title }) => pageTitle(title))
  return (
    <p>
      {entries.length === 1
        ? t("storefrontStudio.media.image.confirmDelete.earlier", {
            count: entries[0].count,
            title: titles[0],
          })
        : t("storefrontStudio.media.image.confirmDelete.earlierOfSeveral", {
            titles: titles.join(", "),
            // Then they are not all pages.
            context: entries.some(describesProduct) ? "product" : undefined,
          })}
    </p>
  )
}
