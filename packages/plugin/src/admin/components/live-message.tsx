import { CheckCircleSolid } from "@medusajs/icons"
import { Button, toast } from "@medusajs/ui"
import { useEffect, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import type { Entry } from "../lib/entries"
import type { Storefront } from "../lib/storefronts"
import { useLivePage } from "../lib/use-storefronts"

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

/**
 * Says once that the page is live, with a link to it. It is a message of Medusa,
 * so it stays when the editor is closed.
 */
export const LiveMessage = ({
  title,
  entry,
  storefront,
}: {
  title: string
  /** As the publish has answered it. */
  entry: Entry
  /** The one that the preview is on. */
  storefront: Storefront | undefined
}) => {
  const { t } = useTranslation()
  const { address, reason } = useLivePage(entry, storefront)

  useEffect(() => {
    const open = t("storefrontStudio.livePage.open")
    shown = toast.custom(
      () => (
        <Message
          title={t("storefrontStudio.editor.publish.done", { title })}
          text={reason && t(`storefrontStudio.livePage.reasons.${reason}`)}
        >
          {address === undefined ? (
            <Button type="button" size="small" variant="secondary" disabled>
              {open}
            </Button>
          ) : (
            <Button asChild size="small" variant="secondary">
              <a href={address} target="_blank" rel="noreferrer">
                {open}
              </a>
            </Button>
          )}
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
