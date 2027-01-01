import { CheckCircleSolid } from "@medusajs/icons"
import { Button, toast } from "@medusajs/ui"
import { useEffect, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { textContextOf } from "../lib/edited-type"
import type { Entry } from "../lib/entries"
import type { EditedProduct } from "../lib/product-descriptions"
import type { Storefront } from "../lib/storefronts"
import { useLivePage, useLiveProduct } from "../lib/use-storefronts"

/** In milliseconds. Longer than Medusa's own, because there is a link in it. */
const DURATION = 8_000

/** The last one, also when its time is over. */
let shown: ReturnType<typeof toast.custom> | undefined

/** Before something opens that it would cover. */
export const hideLiveMessage = () => {
  if (shown !== undefined) {
    toast.dismiss(shown)
    shown = undefined
  }
}

/** Says once that the page is live, with a link to it. */
export const LivePageMessage = ({
  entry,
  storefront,
  ...props
}: {
  title: string
  /** As the publish has answered it. */
  entry: Entry
  /** The one that the preview is on. */
  storefront: Storefront | undefined
}) => {
  const { t } = useTranslation()
  const { address, reason } = useLivePage(entry, storefront)
  const context = textContextOf(entry.type)
  return (
    <LiveMessage
      {...props}
      text={
        reason && t(`storefrontStudio.livePage.reasons.${reason}`, { context })
      }
      open={t("storefrontStudio.livePage.open", { context })}
      address={address}
    />
  )
}

/** The same of a description, with a link to its product. */
export const LiveDescriptionMessage = ({
  product: { product },
  storefront,
  ...props
}: {
  title: string
  product: EditedProduct
  storefront: Storefront | undefined
}) => {
  const { t } = useTranslation()
  const { address, reason } = useLiveProduct(product, storefront)
  return (
    <LiveMessage
      {...props}
      text={
        reason &&
        t(
          reason === "notPublished"
            ? "storefrontStudio.products.editor.liveLater"
            : `storefrontStudio.products.openLive.${reason}`
        )
      }
      open={t("storefrontStudio.products.actions.openLive")}
      address={address}
    />
  )
}

/**
 * It is a message of Medusa, so it stays when the editor is closed. What every page
 * shows has no link of its own.
 */
export const LiveMessage = ({
  title,
  text,
  open,
  address,
}: {
  title: string
  /** Why nobody can be sent there. */
  text?: string
  /** What the link is called. Missing when there is none. */
  open?: string
  address?: string
}) => {
  useEffect(() => {
    shown = toast.custom(
      () => (
        <Message title={title} text={text}>
          {open !== undefined &&
            (address === undefined ? (
              <Button type="button" size="small" variant="secondary" disabled>
                {open}
              </Button>
            ) : (
              <Button asChild size="small" variant="secondary">
                <a href={address} target="_blank" rel="noreferrer">
                  {open}
                </a>
              </Button>
            ))}
        </Message>
      ),
      // Where it does not cover the header.
      { position: "bottom-right", duration: DURATION }
    )
  }, [])

  return null
}

/**
 * Medusa's `Toast` has its action below the text, as a text only, which can be
 * neither a link nor disabled. This was drawn with a button beside it.
 */
const Message = ({
  title,
  text,
  children,
}: {
  title: string
  text: string | undefined
  children: ReactNode
}) => (
  <div className="sfs-live-message bg-ui-bg-base shadow-elevation-flyout rounded-lg">
    <CheckCircleSolid aria-hidden className="shrink-0 text-ui-tag-green-icon" />
    <div className="sfs-live-message-text">
      <p className="txt-compact-small-plus text-ui-fg-base">{title}</p>
      {text && <p className="sfs-hint text-ui-fg-muted">{text}</p>}
    </div>
    {children}
  </div>
)
