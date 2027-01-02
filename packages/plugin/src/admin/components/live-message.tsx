import { CheckCircleSolid } from "@medusajs/icons"
import { Button, toast } from "@medusajs/ui"
import {
  useEffect,
  useEffectEvent,
  useId,
  type ReactElement,
  type ReactNode,
} from "react"
import { useTranslation } from "react-i18next"
import { recordTexts, type EditedRecord } from "../lib/api/described-records"
import { useTextsOf } from "../lib/texts/type-texts"
import type { Entry } from "../lib/api/entries"
import type { Storefront } from "../lib/storefronts"
import { useLivePage, useLiveRecord } from "../lib/api/use-storefronts"

/** In milliseconds. Longer than Medusa's own, because there is a link in it. */
const DURATION = 8_000

/** The last one, also when its time is over. */
let shown: string | number | undefined

/** Medusa has it from 2.24.2 only. */
const {
  custom,
}: Pick<typeof toast, "success"> & {
  custom?: (message: () => ReactElement, options: object) => string | number
} = toast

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
  const about = useTextsOf()(entry.type)
  return (
    <LiveMessage
      {...props}
      text={reason && t(`storefrontStudio.livePage.reasons.${reason}`, about)}
      open={t("storefrontStudio.livePage.open", about)}
      address={address}
    />
  )
}

/** The same of what describes a record of Medusa, with a link to that. */
export const LiveRecordMessage = ({
  record: { kind, record },
  storefront,
  ...props
}: {
  title: string
  record: EditedRecord
  storefront: Storefront | undefined
}) => {
  const { t } = useTranslation()
  const { address, reason } = useLiveRecord(record, storefront)
  return (
    <LiveMessage
      {...props}
      text={
        reason &&
        t(
          `${recordTexts(kind)}.${
            // Of a record that visitors cannot see yet.
            record?.hidden ? "editor.liveLater" : `openLive.${reason}`
          }`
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
  // With it, React's development mode, which runs each effect twice, has one message.
  const id = useId()
  const show = useEffectEvent(() => {
    // Where it does not cover the header.
    const options = { id, position: "bottom-right", duration: DURATION } as const
    const link = address !== undefined && (
      <a href={address} target="_blank" rel="noreferrer">
        {open}
      </a>
    )
    if (!custom) {
      // In Medusa's own looks, with the link in place of the text.
      shown = toast.success(title, { description: link || text, ...options })
      return
    }
    shown = custom(
      () => (
        <Message title={title} text={text}>
          {open !== undefined &&
            (link ? (
              <Button asChild size="small" variant="secondary">
                {link}
              </Button>
            ) : (
              <Button type="button" size="small" variant="secondary" disabled>
                {open}
              </Button>
            ))}
        </Message>
      ),
      options
    )
  })
  useEffect(() => show(), [])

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
