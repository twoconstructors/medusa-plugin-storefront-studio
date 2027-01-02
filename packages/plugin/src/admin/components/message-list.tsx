import { Envelope } from "@medusajs/icons"
import { clx, Container, Heading, Table, Text } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import { Link, useLocation } from "react-router-dom"
import {
  deleteMessages,
  findMessageIds,
  useChannelOf,
  useForbidden,
  useMessages,
  type Message,
} from "../lib/api/messages"
import { useContentPermissions } from "../lib/api/content-permissions"
import { touched } from "../lib/api/query-keys"
import { useSalesChannels } from "../lib/api/sales-channels"
import { MESSAGES_PATH } from "../lib/sections"
import { useReceivedAt } from "../lib/texts/use-edited-at"
import {
  useListQuery,
  type ListFilter,
  type ListQuery,
} from "../lib/hooks/use-list-query"
import { asShown, usePageTitle } from "../lib/texts/use-page-title"
import { useSelection, type Selection } from "../lib/hooks/use-selection"
import { ListBar } from "./list-bar"
import {
  EmptyList,
  ListFailure,
  ListLoading,
  ListPagination,
  NoMatches,
  useLastPage,
} from "./list-parts"
import { SelectCell, SelectionBar, SelectPageCell } from "./selection"

export const MESSAGES_HEADING_ID = "sfs-messages"
/** The link of a message in the list. */
export const messageLinkId = (id: string) => `sfs-message-${id}`

const SALES_CHANNEL = "sales_channel_id"

/** What visitors sent through the contact forms, the last one first. */
export const MessageList = () => {
  const { t } = useTranslation()
  const channels = useSalesChannels()
  const received = t("storefrontStudio.messages.columns.received")
  const filters: ListFilter[] = [
    { key: "created_at", label: received, type: "date" },
  ]
  // With one sales channel, there is nothing to choose from. Without an answer, the
  // filter has no options, and the list waits if the address has it.
  if (!channels.data || channels.data.length > 1) {
    filters.unshift({
      key: SALES_CHANNEL,
      label: t("storefrontStudio.messages.columns.channel"),
      type: "select",
      options: channels.data?.map(({ id, name }) => ({
        value: id,
        label: name,
      })),
    })
  }
  const orders = [
    { key: "name", label: t("storefrontStudio.messages.columns.name") },
    { key: "created_at", label: received },
  ]
  const list = useListQuery({ filters, orders, defaultOrder: "-created_at" })
  const messages = useMessages(list.request, { enabled: list.isReady })
  const keepDays = messages.data?.keep_days
  // Then there is nothing to search or sort.
  const isEmpty =
    messages.data?.count === 0 &&
    !messages.isPlaceholderData &&
    !list.isNarrowed
  const selection = useSelection(list, messages.data?.form_messages)
  const { pathname } = useLocation()
  const deleteForbidden = useForbidden(
    "storefrontStudio.messages.message.confirmDelete.forbidden"
  )

  return (
    <Container
      className={clx("p-0", selection.ids.length > 0 && "sfs-selecting")}
    >
      <div className="sfs-list-header">
        <div>
          <div
            id={MESSAGES_HEADING_ID}
            tabIndex={-1}
            className="outline-hidden"
          >
            <Heading>{t("storefrontStudio.messages.title")}</Heading>
          </div>
          <Text size="small" leading="compact" className="text-ui-fg-muted">
            {t("storefrontStudio.messages.text")}
            {typeof keepDays === "number" &&
              ` ${t("storefrontStudio.messages.kept", { count: keepDays })}`}
          </Text>
        </div>
      </div>
      {!isEmpty && <ListBar list={list} filters={filters} orders={orders} />}
      <Messages
        list={list}
        messages={messages}
        channels={channels}
        selection={selection}
      />
      <SelectionBar
        selection={selection}
        count={messages.data?.count ?? 0}
        // A message has an address of its own.
        isPaused={pathname !== MESSAGES_PATH}
        texts="storefrontStudio.messages.confirmDeleteSeveral"
        findAll={() => findMessageIds(list.request)}
        remove={deleteMessages}
        touches={touched.messages}
        reason={deleteForbidden}
        headingId={MESSAGES_HEADING_ID}
      />
    </Container>
  )
}

const Messages = ({
  list,
  messages,
  channels,
  selection,
}: {
  list: ListQuery
  messages: ReturnType<typeof useMessages>
  channels: ReturnType<typeof useSalesChannels>
  selection: Selection
}) => {
  const { t } = useTranslation()
  const { data, error, isError, isFetching, isPlaceholderData } = messages
  const forbidden = useForbidden()
  const { lastPage, isPastEnd } = useLastPage(list, messages)

  // Without the channels, a filter by one cannot be shown or trusted.
  if (list.waitsFor.includes(SALES_CHANNEL) && channels.isError) {
    return (
      <ListFailure text={t("storefrontStudio.channels.error")} failed={channels} />
    )
  }
  if (!data && isError) {
    return (
      <ListFailure
        text={t("storefrontStudio.messages.error")}
        reason={forbidden(error)}
        failed={messages}
      />
    )
  }
  // An empty list from before says nothing about the one that is on its way.
  const isUnknown = data?.count === 0 && isPlaceholderData
  if (!data || isUnknown || isPastEnd || channels.isPending) {
    return <ListLoading text={t("storefrontStudio.messages.loading")} />
  }
  if (data.count === 0) {
    return list.isNarrowed ? (
      <NoMatches />
    ) : (
      <EmptyList
        icon={Envelope}
        title={t("storefrontStudio.messages.empty.title")}
        text={t("storefrontStudio.messages.empty.text")}
      />
    )
  }
  return (
    <div aria-busy={isFetching}>
      <div className="sfs-table-room">
        <MessageTable
          messages={data.form_messages}
          channels={channels}
          selection={selection}
        />
      </div>
      <ListPagination list={list} count={data.count} lastPage={lastPage} />
    </div>
  )
}

const MessageTable = ({
  messages,
  channels,
  selection,
}: {
  messages: Message[]
  channels: ReturnType<typeof useSalesChannels>
  selection: Selection
}) => {
  const { t } = useTranslation()
  const receivedAt = useReceivedAt()
  const channelOf = useChannelOf(channels)
  const pageTitle = usePageTitle()
  // The list stays as it is while a message is open over it.
  const { search } = useLocation()
  // All that the bar does with what is selected is to delete it.
  const canSelect =
    useContentPermissions("customer").missing("delete") === undefined
  // With one sales channel, there is nothing to tell apart.
  const hasChannels = !channels.data || channels.data.length > 1
  const columns = [
    "name",
    "email",
    "message",
    "page",
    ...(hasChannels ? ["channel"] : []),
    "received",
  ]

  return (
    <Table className="sfs-table sfs-message-table border-t">
      <Table.Header className="sfs-wide">
        <Table.Row>
          {canSelect && <SelectPageCell selection={selection} />}
          {columns.map((column) => (
            <Table.HeaderCell key={column} className={`sfs-message-${column}`}>
              {t(`storefrontStudio.messages.columns.${column}`)}
            </Table.HeaderCell>
          ))}
        </Table.Row>
      </Table.Header>
      <Table.Body>
        {messages.map((message) => {
          const { id, name, email, created_at } = message
          const page = pageTitle(message.entry_title)
          const channel = channelOf(message)
          const text = asShown(message.message)
          const received = (
            <time dateTime={created_at}>{receivedAt(new Date(created_at))}</time>
          )
          return (
            <Table.Row key={id}>
              {canSelect && (
                <SelectCell id={id} name={name} selection={selection} />
              )}
              <Table.Cell>
                <div className="sfs-title">
                  <Link
                    id={messageLinkId(id)}
                    to={{ pathname: `${MESSAGES_PATH}/${id}`, search }}
                    title={name}
                    className="sfs-cut rounded-md text-ui-fg-base font-medium outline-hidden focus-visible:shadow-borders-focus"
                  >
                    {name}
                  </Link>
                </div>
                <div className="sfs-narrow">
                  <div className="sfs-cut">{text}</div>
                  <div className="text-ui-fg-muted">{received}</div>
                </div>
              </Table.Cell>
              <Table.Cell className="sfs-wide sfs-cut" title={email}>
                {email}
              </Table.Cell>
              <Table.Cell className="sfs-wide sfs-cut">{text}</Table.Cell>
              <Table.Cell className="sfs-wide sfs-cut" title={page}>
                {page}
              </Table.Cell>
              {hasChannels && (
                <Table.Cell className="sfs-wide sfs-cut" title={channel}>
                  {channel}
                </Table.Cell>
              )}
              <Table.Cell className="sfs-wide">{received}</Table.Cell>
            </Table.Row>
          )
        })}
      </Table.Body>
    </Table>
  )
}
