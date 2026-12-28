import { ArrowUpRightOnBox, EyeSlash, Trash } from "@medusajs/icons"
import { DropdownMenu } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import type { DescribedProduct } from "../lib/product-descriptions"
import { liveProductOf } from "../lib/storefronts"
import { usePageTitle } from "../lib/use-page-title"
import { useStorefronts } from "../lib/use-storefronts"
import { MenuAction } from "./menu-action"
import { RowMenu } from "./row-menu"

/** The actions that ask something first. */
export type ProductDialog = "unpublish" | "delete"

export const ProductActions = ({
  product,
  onOpen,
}: {
  product: DescribedProduct
  onOpen: (dialog: ProductDialog) => void
}) => {
  const { t } = useTranslation()
  const title = usePageTitle()(product.title)
  const { address, reason } = liveProductOf(product, useStorefronts().data)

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
            reason={none ?? notLive}
            onSelect={afterwards(() => onOpen("unpublish"))}
          />
          <MenuAction
            icon={<Trash />}
            label={t("storefrontStudio.products.actions.delete")}
            isDangerous
            reason={none}
            onSelect={afterwards(() => onOpen("delete"))}
          />
        </>
      )}
    </RowMenu>
  )
}
