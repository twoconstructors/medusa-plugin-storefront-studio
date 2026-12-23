import { NoRecords, NoResults } from "@medusajs/dashboard/components"
import { DocumentText, ExclamationCircle } from "@medusajs/icons"
import {
  Button,
  Container,
  Heading,
  Skeleton,
  StatusBadge,
  Table,
  Text,
} from "@medusajs/ui"
import { useEffect } from "react"
import { useTranslation } from "react-i18next"
import { useEntries, type ListedEntry } from "../lib/entries"
import { useSalesChannels, type SalesChannel } from "../lib/sales-channels"
import { useEditedAt } from "../lib/use-edited-at"
import { useErrorText } from "../lib/use-error-text"
import {
  PAGE_SIZE,
  useListQuery,
  type ListFilter,
  type ListQuery,
} from "../lib/use-list-query"
import { ListBar } from "./list-bar"

/** In pixels, for what stands in for the table. */
const EMPTY_HEIGHT = 240

export const PageList = () => {
  const { t } = useTranslation()
  const channels = useSalesChannels()
  const filters = usePageFilters(channels)
  const orders = [
    { key: "title", label: t("storefrontStudio.pages.columns.title") },
    { key: "created_at", label: t("storefrontStudio.pages.filters.created") },
    { key: "updated_at", label: t("storefrontStudio.pages.columns.edited") },
  ]
  const list = useListQuery({ filters, orders, defaultOrder: "-updated_at" })
  const entries = useEntries(
    { type: "page", ...list.request },
    { enabled: list.isReady }
  )
  // Then there is nothing to search or sort.
  const isEmpty =
    entries.data?.count === 0 && !entries.isPlaceholderData && !list.isNarrowed

  return (
    <Container className="p-0">
      <div className="px-6 py-4">
        <Heading>{t("storefrontStudio.pages.title")}</Heading>
      </div>
      {!isEmpty && <ListBar list={list} filters={filters} orders={orders} />}
      <Pages list={list} entries={entries} channels={channels} />
    </Container>
  )
}

const usePageFilters = (
  channels: ReturnType<typeof useSalesChannels>
): ListFilter[] => {
  const { t } = useTranslation()
  const filters: ListFilter[] = [
    {
      key: "status",
      label: t("storefrontStudio.pages.columns.status"),
      type: "select",
      options: Object.keys(statusColors).map((status) => ({
        value: status,
        label: t(`storefrontStudio.status.${status}`),
      })),
    },
    {
      key: "created_at",
      label: t("storefrontStudio.pages.filters.created"),
      type: "date",
    },
    {
      key: "updated_at",
      label: t("storefrontStudio.pages.columns.edited"),
      type: "date",
    },
  ]
  // With one sales channel, there is nothing to choose from. Without an answer,
  // the filter has no options, and the list waits if the address has it.
  if (!channels.data || channels.data.length > 1) {
    filters.splice(1, 0, {
      key: "sales_channel_id",
      label: t("storefrontStudio.pages.filters.channel"),
      type: "select",
      options: channels.data?.map(({ id, name }) => ({
        value: id,
        label: name,
      })),
    })
  }
  return filters
}

const Pages = ({
  list: { pageIndex, goToPage, isNarrowed, isReady },
  entries,
  channels,
}: {
  list: ListQuery
  entries: ReturnType<typeof useEntries>
  channels: ReturnType<typeof useSalesChannels>
}) => {
  const { t } = useTranslation()
  const errorText = useErrorText()
  const { data, isFetching, isPlaceholderData } = entries

  // Such as in an old link.
  const lastPage = data ? Math.max(Math.ceil(data.count / PAGE_SIZE) - 1, 0) : 0
  const isPastEnd =
    data !== undefined && !isPlaceholderData && pageIndex > lastPage
  useEffect(() => {
    if (isPastEnd) {
      goToPage(lastPage, { replace: true })
    }
  }, [isPastEnd])

  // Without the channels, a filter by one cannot be shown or trusted.
  const needsChannels = !isReady && channels.isError
  if (needsChannels || (!data && entries.isError)) {
    const failed = needsChannels ? channels : entries
    return (
      <div
        role="alert"
        className="flex flex-col items-center justify-center gap-y-4 border-t px-6"
        style={{ minHeight: EMPTY_HEIGHT, textAlign: "center" }}
      >
        <div className="flex flex-col items-center gap-y-1">
          <ExclamationCircle className="text-ui-fg-subtle" />
          <Text size="small" leading="compact" weight="plus">
            {t(
              needsChannels
                ? "storefrontStudio.channels.error"
                : "storefrontStudio.pages.error"
            )}
          </Text>
          <Text size="small" className="text-ui-fg-muted">
            {errorText(failed.error)}
          </Text>
        </div>
        <Button
          size="small"
          variant="secondary"
          isLoading={failed.isFetching}
          onClick={() => failed.refetch()}
        >
          {t("storefrontStudio.list.tryAgain")}
        </Button>
      </div>
    )
  }
  // An empty list from before says nothing about the one that is on its way.
  const isUnknown = data?.count === 0 && isPlaceholderData
  if (!data || isUnknown || isPastEnd || channels.isPending) {
    return <Loading />
  }
  if (data.count === 0 && isNarrowed) {
    return (
      <div role="status" className="border-t">
        <NoResults
          title={t("storefrontStudio.list.noResults.title")}
          message={t("storefrontStudio.list.noResults.text")}
        />
      </div>
    )
  }
  if (data.count === 0) {
    return (
      <div
        className="flex items-center border-t"
        style={{ minHeight: EMPTY_HEIGHT }}
      >
        <NoRecords
          icon={<DocumentText className="text-ui-fg-muted" />}
          title={t("storefrontStudio.pages.empty.title")}
          message={t("storefrontStudio.pages.empty.text")}
        />
      </div>
    )
  }
  return (
    <div aria-busy={isFetching}>
      <PageTable entries={data.entries} channels={channels.data} />
      <Table.Pagination
        count={data.count}
        pageSize={PAGE_SIZE}
        pageIndex={pageIndex}
        pageCount={lastPage + 1}
        canPreviousPage={pageIndex > 0}
        canNextPage={pageIndex < lastPage}
        previousPage={() => goToPage(pageIndex - 1)}
        nextPage={() => goToPage(pageIndex + 1)}
        translations={{
          of: t("storefrontStudio.list.of"),
          results: t("storefrontStudio.list.results"),
          pages: t("storefrontStudio.list.pages"),
          prev: t("storefrontStudio.list.previous"),
          next: t("storefrontStudio.list.next"),
        }}
      />
    </div>
  )
}

const statusColors = {
  draft: "grey",
  published: "green",
  changed: "orange",
} as const

/** `channels` is missing when they could not be loaded. */
const PageTable = ({
  entries,
  channels,
}: {
  entries: ListedEntry[]
  channels: SalesChannel[] | undefined
}) => {
  const { t } = useTranslation()
  const editedAt = useEditedAt()
  // With one sales channel, there is nothing to tell apart.
  const hasChannels = channels === undefined || channels.length > 1

  return (
    <Table className="sfs-table border-t">
      <Table.Header className="sfs-wide">
        <Table.Row>
          <Table.HeaderCell className="sfs-title-column">
            {t("storefrontStudio.pages.columns.title")}
          </Table.HeaderCell>
          <Table.HeaderCell>
            {t("storefrontStudio.pages.columns.address")}
          </Table.HeaderCell>
          <Table.HeaderCell className="sfs-status-column">
            {t("storefrontStudio.pages.columns.status")}
          </Table.HeaderCell>
          {hasChannels && (
            <Table.HeaderCell>
              {t("storefrontStudio.pages.columns.channels")}
            </Table.HeaderCell>
          )}
          <Table.HeaderCell className="sfs-edited-column">
            {t("storefrontStudio.pages.columns.edited")}
          </Table.HeaderCell>
        </Table.Row>
      </Table.Header>
      <Table.Body>
        {entries.map(({ id, status, draft }) => {
          const address = draft.slug === "" ? "-" : `/${draft.slug}`
          const badge = (
            <StatusBadge color={statusColors[status]}>
              {t(`storefrontStudio.status.${status}`)}
            </StatusBadge>
          )
          return (
            <Table.Row key={id}>
              <Table.Cell className="sfs-cut" title={draft.title}>
                {draft.title === "" ? (
                  <span className="text-ui-fg-muted">
                    {t("storefrontStudio.pages.untitled")}
                  </span>
                ) : (
                  <span className="text-ui-fg-base font-medium">
                    {draft.title}
                  </span>
                )}
                <div className="sfs-narrow">{badge}</div>
              </Table.Cell>
              <Table.Cell className="sfs-wide sfs-cut" title={address}>
                {address}
              </Table.Cell>
              <Table.Cell className="sfs-wide">{badge}</Table.Cell>
              {hasChannels && (
                <ChannelsCell ids={draft.sales_channel_ids} known={channels} />
              )}
              <Table.Cell className="sfs-wide sfs-cut">
                <time dateTime={draft.saved_at}>
                  {editedAt(new Date(draft.saved_at))}
                </time>
              </Table.Cell>
            </Table.Row>
          )
        })}
      </Table.Body>
    </Table>
  )
}

const ChannelsCell = ({
  ids,
  known,
}: {
  ids: string[] | null
  known: SalesChannel[] | undefined
}) => {
  const { t } = useTranslation()

  const names = ids?.map(
    (id) =>
      known?.find((channel) => channel.id === id)?.name ??
      t("storefrontStudio.channels.deleted")
  )
  let text: string
  if (!ids || !names) {
    text = t("storefrontStudio.channels.all")
  } else if (ids.length === 0) {
    text = t("storefrontStudio.channels.none")
  } else if (!known) {
    text = t("storefrontStudio.channels.number", { count: ids.length })
  } else if (names.length > 2) {
    text = t("storefrontStudio.channels.more", {
      names: names.slice(0, 2).join(", "),
      count: names.length - 2,
    })
  } else {
    text = names.join(", ")
  }
  return (
    <Table.Cell
      className="sfs-wide sfs-cut"
      title={known && names ? names.join(", ") : text}
    >
      {text}
    </Table.Cell>
  )
}

const Loading = () => {
  const { t } = useTranslation()
  return (
    <div role="status" className="flex flex-col gap-y-2 px-6 py-4">
      <span className="sr-only">{t("storefrontStudio.pages.loading")}</span>
      {Array.from({ length: 6 }, (_, index) => (
        <Skeleton key={index} style={{ height: 32 }} />
      ))}
    </div>
  )
}
