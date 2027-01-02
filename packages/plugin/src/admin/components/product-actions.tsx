import {
  ArrowUpRightOnBox,
  EyeSlash,
  PencilSquare,
  Trash,
} from "@medusajs/icons"
import { DropdownMenu } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import { useLocation, useNavigate } from "react-router-dom"
import { useContentPermissions } from "../lib/api/content-permissions"
import type { DescribedProduct } from "../lib/api/product-descriptions"
import { editorPath, PRODUCTS_PATH } from "../lib/sections"
import { liveRecordOf, visibilityOfProduct } from "../lib/storefronts"
import { usePageTitle } from "../lib/texts/use-page-title"
import { useStorefronts } from "../lib/api/use-storefronts"
import { useWriteFor } from "../lib/api/use-write-for"
import { MenuAction } from "./menu-action"
import type { RecordDialog } from "./record-actions"
import { focusRowMenu, RowMenu } from "./row-menu"

/**
 * Opens the editor over the list. A product without a description gets its first
 * draft before that.
 */
const useEdit = ({ id, entry }: DescribedProduct, title: string) => {
  const navigate = useNavigate()
  const location = useLocation()
  const open = (
    entry: { type: string; id: string },
    { search }: { search: string }
  ) => void navigate({ pathname: editorPath(entry), search })
  const { write } = useWriteFor("product", { id, title }, PRODUCTS_PATH, open)

  return () => (entry ? open(entry, location) : write())
}

export const ProductActions = ({
  product,
  onOpen,
}: {
  product: DescribedProduct
  onOpen: (dialog: RecordDialog) => void
}) => {
  const { t } = useTranslation()
  const title = usePageTitle()(product.title)
  const { address, reason } = liveRecordOf(
    { ...product, kind: "product", ...visibilityOfProduct(product) },
    useStorefronts().data
  )
  const edit = useEdit(product, title)
  const { reasonNotTo } = useContentPermissions()

  const none = product.entry
    ? undefined
    : t("storefrontStudio.products.actions.none")
  const notLive = product.entry?.live
    ? undefined
    : t("storefrontStudio.products.unpublish.notLive")

  return (
    <RowMenu
      rowId={product.id}
      label={t("storefrontStudio.products.actions.label", { title })}
    >
      {(afterwards) => (
        <>
          <MenuAction
            icon={<PencilSquare />}
            label={t(
              `storefrontStudio.products.actions.${product.entry ? "edit" : "write"}`
            )}
            reason={
              product.entry ? undefined : reasonNotTo("create", "update")
            }
            onSelect={afterwards(() => {
              // The editor gives the focus back to what has it now.
              focusRowMenu(product.id)
              edit()
            })}
          />
          <MenuAction
            icon={<ArrowUpRightOnBox />}
            label={t("storefrontStudio.products.actions.openLive")}
            reason={
              reason && t(`storefrontStudio.products.openLive.${reason}`)
            }
            href={address}
          />
          <DropdownMenu.Separator />
          <MenuAction
            icon={<EyeSlash />}
            label={t("storefrontStudio.products.actions.unpublish")}
            reason={reasonNotTo("update") ?? none ?? notLive}
            onSelect={afterwards(() => onOpen("unpublish"))}
          />
          <MenuAction
            icon={<Trash />}
            label={t("storefrontStudio.products.actions.delete")}
            isDangerous
            reason={reasonNotTo("delete") ?? none}
            onSelect={afterwards(() => onOpen("delete"))}
          />
        </>
      )}
    </RowMenu>
  )
}
