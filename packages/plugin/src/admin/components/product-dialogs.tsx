import { toast } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import { deleteEntry, unpublishEntry, type ListedEntry } from "../lib/entries"
import type { DescribedProduct } from "../lib/product-descriptions"
import { usePageTitle } from "../lib/use-page-title"
import {
  ConfirmByNameDialog,
  ConfirmDialog,
  type DialogProps,
} from "./confirm-dialog"

type ProductDialogProps = DialogProps & {
  product: DescribedProduct
  /** The description, which the product has. */
  entry: ListedEntry
}

/** What visitors get in place of the description. Medusa's can be empty. */
const usePlainText = ({ description }: DescribedProduct): string => {
  const { t } = useTranslation()
  return t(
    description?.trim()
      ? "storefrontStudio.products.thenPlain"
      : "storefrontStudio.products.thenNothing"
  )
}

export const UnpublishDescriptionDialog = ({
  product,
  entry,
  ...props
}: ProductDialogProps) => {
  const { t } = useTranslation()
  const title = usePageTitle()(product.title)
  const plainText = usePlainText(product)

  return (
    <ConfirmDialog
      {...props}
      title={t("storefrontStudio.products.unpublish.title", { title })}
      description={
        <>
          <p>{plainText}</p>
          <p>{t("storefrontStudio.products.unpublish.stays")}</p>
        </>
      }
      action={t("storefrontStudio.products.actions.unpublish")}
      change={() => unpublishEntry(entry.id)}
      onDone={() =>
        toast.success(t("storefrontStudio.products.unpublish.done", { title }))
      }
    />
  )
}

export const DeleteDescriptionDialog = ({
  product,
  entry,
  ...props
}: ProductDialogProps) => {
  const { t } = useTranslation()
  const title = usePageTitle()(product.title)
  const plainText = usePlainText(product)

  return (
    <ConfirmByNameDialog
      {...props}
      name={title}
      title={t("storefrontStudio.products.delete.title", { title })}
      description={
        <>
          {entry.live && <p>{plainText}</p>}
          <p>{t("storefrontStudio.products.delete.text")}</p>
        </>
      }
      action={t("storefrontStudio.products.actions.delete")}
      change={() => deleteEntry(entry.id)}
      onDone={() =>
        toast.success(t("storefrontStudio.products.delete.done", { title }))
      }
    />
  )
}
