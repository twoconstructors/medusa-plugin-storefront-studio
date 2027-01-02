import { Envelope } from "@medusajs/icons"
import { Button, clx, Drawer, Heading, Skeleton, Text, toast } from "@medusajs/ui"
import { useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { useLocation, useNavigate } from "react-router-dom"
import { useContentPermissions } from "../lib/api/content-permissions"
import { touched } from "../lib/api/query-keys"
import { useRefresh } from "../lib/api/request"
import { useLanguages } from "../lib/api/languages"
import {
  deleteMessage,
  replyLink,
  useChannelOf,
  useForbidden,
  useMessage,
  type Message,
} from "../lib/api/messages"
import { useSalesChannels } from "../lib/api/sales-channels"
import { MESSAGES_PATH } from "../lib/sections"
import { useWholeDate } from "../lib/texts/use-edited-at"
import { isMissing } from "../lib/api/errors"
import { usePageTitle } from "../lib/texts/use-page-title"
import { ActionButton } from "./action-button"
import { ConfirmDialog } from "./confirm-dialog"
import { LoadFailure } from "./load-failure"
import { MESSAGES_HEADING_ID, messageLinkId } from "./message-list"

/** What one visitor wrote, over the list that it was opened from. */
export const MessageDrawer = ({ messageId }: { messageId: string }) => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { search } = useLocation()
  const opened = useMessage(messageId)
  const forbidden = useForbidden()
  const deleteForbidden = useForbidden(
    "storefrontStudio.messages.message.confirmDelete.forbidden"
  )
  const notToDelete = useContentPermissions("customer").reasonNotTo("delete")
  const refresh = useRefresh(touched.messages)
  const languages = useLanguages()
  const channels = useSalesChannels()
  const isLoading = [languages, channels].some(({ isFetched }) => !isFetched)
  // Not shown any longer once it is deleted, also by someone else.
  const message = isMissing(opened.error) ? undefined : opened.data
  /** The dialog takes the drawer's place, and gives it back. */
  const [deleting, setDeleting] = useState<Message>()
  const isDeleted = useRef(false)
  const deleteButton = useRef<HTMLButtonElement>(null)
  const hidden = deleting ? "sfs-out-of-sight" : undefined

  const close = () =>
    void navigate({ pathname: MESSAGES_PATH, search }, { replace: true })

  return (
    <Drawer open onOpenChange={close}>
      <Drawer.Content
        className={clx("sfs-side-drawer", hidden)}
        overlayProps={{ className: hidden }}
        aria-describedby={undefined}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          // It is not in the list after a delete, and with some filters.
          const back =
            document.getElementById(messageLinkId(messageId)) ??
            document.getElementById(MESSAGES_HEADING_ID)
          back?.focus()
        }}
      >
        <Drawer.Header className="sfs-image-title">
          <Drawer.Title asChild>
            <Heading level="h2" className="sfs-cut">
              {message?.name ?? t("storefrontStudio.messages.message.title")}
            </Heading>
          </Drawer.Title>
          {message && (
            <Text size="small" leading="compact" className="text-ui-fg-muted">
              {t("storefrontStudio.messages.message.title")}
            </Text>
          )}
        </Drawer.Header>
        {message && !isLoading ? (
          <>
            <MessageBody
              message={message}
              languages={languages}
              channels={channels}
            />
            <Drawer.Footer className="sfs-message-actions">
              <div className="sfs-image-delete">
                <ActionButton
                  ref={deleteButton}
                  variant={notToDelete ? "secondary" : "transparent"}
                  className={notToDelete ? undefined : "sfs-error"}
                  reason={notToDelete}
                  onClick={() => setDeleting(message)}
                >
                  {t("storefrontStudio.messages.message.delete")}
                </ActionButton>
              </div>
              <Button size="small" asChild>
                <a href={replyLink(message.email)}>
                  <Envelope aria-hidden />
                  {t("storefrontStudio.messages.message.reply")}
                </a>
              </Button>
            </Drawer.Footer>
          </>
        ) : opened.isError && !message ? (
          <LoadFailure
            texts="storefrontStudio.messages.message"
            error={opened.error}
            reason={forbidden(opened.error)}
            isFetching={opened.isFetching}
            onRetry={() => void opened.refetch()}
            onClose={() => {
              // The list below can still have it.
              void refresh()
              close()
            }}
          />
        ) : (
          <Drawer.Body role="status" className="sfs-drawer-body">
            <span className="sr-only">
              {t("storefrontStudio.messages.message.loading")}
            </span>
            <Skeleton style={{ height: 88 }} />
            <Skeleton style={{ height: 144 }} />
          </Drawer.Body>
        )}
      </Drawer.Content>
      {deleting && (
        <ConfirmDialog
          title={t("storefrontStudio.messages.message.confirmDelete.title")}
          description={
            <p>
              {t("storefrontStudio.messages.message.confirmDelete.text", {
                name: deleting.name,
              })}
            </p>
          }
          action={t("storefrontStudio.messages.message.delete")}
          isDangerous
          touches={touched.messages}
          change={() => deleteMessage(messageId)}
          reason={deleteForbidden}
          onDone={() => {
            isDeleted.current = true
            toast.success(
              t("storefrontStudio.messages.message.confirmDelete.done")
            )
          }}
          onClose={() => {
            // After a delete, the drawer goes too, and is not seen again.
            if (isDeleted.current) {
              close()
            } else {
              setDeleting(undefined)
            }
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            deleteButton.current?.focus()
          }}
        />
      )}
    </Drawer>
  )
}

const MessageBody = ({
  message,
  languages,
  channels,
}: {
  message: Message
  languages: ReturnType<typeof useLanguages>
  channels: ReturnType<typeof useSalesChannels>
}) => {
  const { t } = useTranslation()
  const wholeDate = useWholeDate()
  const channelOf = useChannelOf(channels)
  const title = usePageTitle()(message.entry_title)
  const language = languageOf(message, languages.data)

  return (
    <Drawer.Body className="sfs-drawer-body">
      {/* In whatever language it is, which can be one from right to left. */}
      <p dir="auto" className="sfs-message-text text-ui-fg-base">
        {message.message}
      </p>
      <dl className="sfs-image-facts sfs-message-facts txt-compact-small border-t">
        <dt>{t("storefrontStudio.messages.columns.email")}</dt>
        <dd>
          <a
            href={replyLink(message.email)}
            className="rounded-md text-ui-fg-interactive outline-hidden focus-visible:shadow-borders-focus"
          >
            {message.email}
          </a>
        </dd>
        <dt>{t("storefrontStudio.messages.columns.received")}</dt>
        <dd>
          <time dateTime={message.created_at}>
            {wholeDate(new Date(message.created_at))}
          </time>
        </dd>
        <dt>{t("storefrontStudio.messages.message.sentFrom")}</dt>
        <dd>
          {language === undefined
            ? title
            : t("storefrontStudio.messages.message.inLanguage", {
                title,
                language,
              })}
        </dd>
        {/* With one sales channel, there is nothing to tell apart. */}
        {(!channels.data || channels.data.length > 1) && (
          <>
            <dt>{t("storefrontStudio.messages.columns.channel")}</dt>
            <dd>{channelOf(message)}</dd>
          </>
        )}
      </dl>
      <div className="sfs-message-note bg-ui-bg-subtle txt-compact-small text-ui-fg-subtle">
        <span aria-hidden />
        <p>{t("storefrontStudio.messages.message.personal")}</p>
      </div>
    </Drawer.Body>
  )
}

/** `undefined` for the original, when nobody named it or there is no other. */
function languageOf(
  { locale }: Message,
  known: ReturnType<typeof useLanguages>["data"]
): string | undefined {
  if (locale === null) {
    return known && known.languages.length > 0
      ? known.original?.name
      : undefined
  }
  // The store can have removed it since.
  return known?.languages.find(({ code }) => code === locale)?.name ?? locale
}
