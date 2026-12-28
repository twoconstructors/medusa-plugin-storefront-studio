import {
  ArrowUpRightOnBox,
  EyeSlash,
  PencilSquare,
  Trash,
} from "@medusajs/icons"
import { DropdownMenu, toast } from "@medusajs/ui"
import { useMutation } from "@tanstack/react-query"
import { useRef } from "react"
import { useTranslation } from "react-i18next"
import { matchPath, useLocation, useNavigate } from "react-router-dom"
import { createDescription, useRefreshLists } from "../lib/entries"
import type { DescribedProduct } from "../lib/product-descriptions"
import { editorPath, PRODUCTS_PATH } from "../lib/sections"
import { liveProductOf } from "../lib/storefronts"
import { useErrorText } from "../lib/use-error-text"
import { usePageTitle } from "../lib/use-page-title"
import { useStorefronts } from "../lib/use-storefronts"
import { MenuAction } from "./menu-action"
import { focusRowMenu, RowMenu } from "./row-menu"

/** The actions that ask something first. */
export type ProductDialog = "unpublish" | "delete"

/**
 * Opens the editor over the list. A product without a description gets its first
 * draft before that.
 */
const useEdit = ({ id, entry }: DescribedProduct, title: string) => {
  const { t } = useTranslation()
  const errorText = useErrorText()
  const navigate = useNavigate()
  const location = useLocation()
  /** Where the user is when an answer arrives, not where they asked for it. */
  const current = useRef(location)
  current.current = location
  const refreshLists = useRefreshLists()
  const create = useMutation({
    mutationFn: createDescription,
    networkMode: "always",
    // Also when it is not opened.
    onSuccess: () => void refreshLists(),
    onError: (error) => {
      toast.error(t("storefrontStudio.products.write.error", { title }), {
        description: errorText(error),
      })
      // The product can be gone, or its draft be there after all.
      void refreshLists()
    },
  })
  const open = (entry: { type: string; id: string }) =>
    navigate({
      pathname: editorPath(entry),
      search: current.current.search,
    })

  return () => {
    if (entry) {
      open(entry)
    } else if (!create.isPending) {
      create.mutate(id, {
        // Not called after the row is gone. It is still there while the editor of
        // another product is open over the list, which then stays open.
        onSuccess: ({ entry }) => {
          if (matchPath(PRODUCTS_PATH, current.current.pathname)) {
            open(entry)
          }
        },
      })
    }
  }
}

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
  const edit = useEdit(product, title)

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
