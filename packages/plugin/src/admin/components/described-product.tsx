import { Button, Skeleton } from "@medusajs/ui"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { useHref } from "react-router-dom"
import type { EditedProduct } from "../lib/product-descriptions"
import { medusaProductPath } from "../lib/sections"

/**
 * Above a description: whose it is, what Medusa has of the product and not this
 * form, and the way to it there.
 */
export const DescribedProductNotice = ({
  product: edited,
}: {
  product: EditedProduct
}) => {
  const { t } = useTranslation()
  const text = (key: string) => t(`storefrontStudio.products.editor.${key}`)
  const { state, product, name, isFetching, refetch } = edited

  if (state === "loading") {
    return <Skeleton style={{ height: 66 }} />
  }
  if (!product) {
    return (
      <Notice
        action={
          state === "failed" && (
            <Button
              type="button"
              size="small"
              variant="secondary"
              isLoading={isFetching}
              onClick={refetch}
            >
              {t("storefrontStudio.list.tryAgain")}
            </Button>
          )
        }
      >
        <p>{text(state)}</p>
      </Notice>
    )
  }
  return (
    <Notice action={<OpenProduct id={product.id} />}>
      <p>
        <strong className="txt-compact-small-plus text-ui-fg-base">
          {name}
        </strong>{" "}
        {text("keeps")}
      </p>
      {product.status !== "published" && <p>{text("notPublished")}</p>}
    </Notice>
  )
}

/** Opens beside the editor, which keeps what there is to undo. */
const OpenProduct = ({ id }: { id: string }) => {
  const { t } = useTranslation()
  const address = useHref(medusaProductPath(id))
  return (
    <Button asChild size="small" variant="secondary">
      <a href={address} target="_blank" rel="noreferrer">
        {t("storefrontStudio.products.editor.open")}
      </a>
    </Button>
  )
}

const Notice = ({
  action,
  children,
}: {
  action: ReactNode
  children: ReactNode
}) => (
  <div className="sfs-tip sfs-described-product bg-ui-bg-subtle txt-compact-small text-ui-fg-subtle rounded-lg border">
    <span aria-hidden className="sfs-tip-bar" />
    <div className="sfs-notice-text flex flex-col gap-y-1">{children}</div>
    {action}
  </div>
)
