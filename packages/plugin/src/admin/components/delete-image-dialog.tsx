import { toast } from "@medusajs/ui"
import { useRef } from "react"
import { useTranslation } from "react-i18next"
import type { DefinitionDescription } from "../../definitions"
import { deleteUnusedImage, type OpenedImage } from "../lib/api/images"
import { touched } from "../lib/api/query-keys"
import { asShown, useEntryNames } from "../lib/texts/use-page-title"
import { ConfirmDialog } from "./confirm-dialog"

/** Asks before an image is deleted, and names the entries that could miss it. */
export const DeleteImageDialog = ({
  image: { id, name: storedName, earlier_versions },
  types,
  onDeleted,
  onClose,
  onCloseAutoFocus,
}: {
  image: OpenedImage
  /** The content types. Missing when they could not be loaded. */
  types: DefinitionDescription[] | undefined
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
            <EarlierVersions entries={earlier_versions} types={types} />
          )}
        </>
      }
      action={t("storefrontStudio.media.image.delete")}
      isDangerous
      touches={touched.images}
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
  types,
}: {
  entries: OpenedImage["earlier_versions"]
  types: DefinitionDescription[] | undefined
}) => {
  const { t } = useTranslation()
  const titles = useEntryNames(entries, types).map(({ name }) => name)
  const [first, ...others] = entries
  return (
    <p>
      {first && others.length === 0
        ? t("storefrontStudio.media.image.confirmDelete.earlier", {
            count: first.count,
            title: titles[0],
          })
        : t("storefrontStudio.media.image.confirmDelete.earlierOfSeveral", {
            titles: titles.join(", "),
            // Then they are not all pages.
            context: entries.every(({ type }) => type === "page")
              ? undefined
              : "product",
          })}
    </p>
  )
}
