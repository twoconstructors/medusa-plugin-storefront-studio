import { NoRecords } from "@medusajs/dashboard/components"
import { ExclamationCircle } from "@medusajs/icons"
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
import { PAGE_SIZE, useListPage } from "../lib/use-list-page"

/** In pixels, for what stands in for the table. */
const EMPTY_HEIGHT = 240

export const PageList = () => {
  const { t } = useTranslation()
  return (
    <Container className="p-0">
      <div className="px-6 py-4">
        <Heading>{t("storefrontStudio.pages.title")}</Heading>
      </div>
      <Pages />
    </Container>
  )
}

const Pages = () => {
  const { t } = useTranslation()
  const { pageIndex, goToPage } = useListPage()
  const { data, isError, isFetching, isPlaceholderData, refetch } = useEntries({
    type: "page",
    offset: pageIndex * PAGE_SIZE,
    limit: PAGE_SIZE,
  })
  const channels = useSalesChannels()

  // Such as in an old link.
  const lastPage = data ? Math.max(Math.ceil(data.count / PAGE_SIZE) - 1, 0) : 0
  const isPastEnd =
    data !== undefined && !isPlaceholderData && pageIndex > lastPage
  useEffect(() => {
    if (isPastEnd) {
      goToPage(lastPage, { replace: true })
    }
  }, [isPastEnd])

  if (!data && isError) {
    return (
      <div
        role="alert"
        className="flex flex-col items-center justify-center gap-y-4 border-t px-6"
        style={{ minHeight: EMPTY_HEIGHT, textAlign: "center" }}
      >
        <div className="flex flex-col items-center gap-y-1">
          <ExclamationCircle className="text-ui-fg-subtle" />
          <Text size="small" leading="compact" weight="plus">
            {t("storefrontStudio.pages.error.title")}
          </Text>
          <Text size="small" className="text-ui-fg-muted">
            {t("storefrontStudio.pages.error.text")}
          </Text>
        </div>
        <Button
          size="small"
          variant="secondary"
          isLoading={isFetching}
          onClick={() => refetch()}
        >
          {t("storefrontStudio.list.tryAgain")}
        </Button>
      </div>
    )
  }
  if (!data || isPastEnd || channels.isPending) {
    return <Loading />
  }
  if (data.count === 0) {
    return (
      <div
        className="flex items-center border-t"
        style={{ minHeight: EMPTY_HEIGHT }}
      >
        <NoRecords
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
  const { t, i18n } = useTranslation()
  // With one sales channel, there is nothing to tell apart.
  const hasChannels = channels === undefined || channels.length > 1
  const date = new Intl.DateTimeFormat(toLocale(i18n.language), {
    dateStyle: "medium",
  })
  const time = new Intl.DateTimeFormat(toLocale(i18n.language), {
    dateStyle: "medium",
    timeStyle: "short",
  })

  return (
    <Table className="sfs-table">
      <Table.Header>
        <Table.Row>
          <Table.HeaderCell className="sfs-title-column">
            {t("storefrontStudio.pages.columns.title")}
          </Table.HeaderCell>
          <Table.HeaderCell className="sfs-wide">
            {t("storefrontStudio.pages.columns.address")}
          </Table.HeaderCell>
          <Table.HeaderCell className="sfs-status-column">
            {t("storefrontStudio.pages.columns.status")}
          </Table.HeaderCell>
          {hasChannels && (
            <Table.HeaderCell className="sfs-wide">
              {t("storefrontStudio.pages.columns.channels")}
            </Table.HeaderCell>
          )}
          <Table.HeaderCell className="sfs-wide sfs-edited-column">
            {t("storefrontStudio.pages.columns.edited")}
          </Table.HeaderCell>
        </Table.Row>
      </Table.Header>
      <Table.Body>
        {entries.map(({ id, status, draft }) => {
          const address = draft.slug === "" ? "-" : `/${draft.slug}`
          const savedAt = new Date(draft.saved_at)
          return (
            <Table.Row key={id}>
              <Table.Cell className="sfs-cut" title={draft.title}>
                {draft.title === "" ? (
                  <span className="text-ui-fg-muted">
                    {t("storefrontStudio.pages.untitled")}
                  </span>
                ) : (
                  <span className="text-ui-fg-base">{draft.title}</span>
                )}
              </Table.Cell>
              <Table.Cell className="sfs-wide sfs-cut" title={address}>
                {address}
              </Table.Cell>
              <Table.Cell>
                <StatusBadge color={statusColors[status]}>
                  {t(`storefrontStudio.status.${status}`)}
                </StatusBadge>
              </Table.Cell>
              {hasChannels && (
                <ChannelsCell ids={draft.sales_channel_ids} known={channels} />
              )}
              <Table.Cell className="sfs-wide sfs-cut">
                <time dateTime={draft.saved_at} title={time.format(savedAt)}>
                  {date.format(savedAt)}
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

/** Medusa writes some languages as `ptBR`, which `Intl` refuses. */
const toLocale = (language: string) =>
  language.replace(/^([a-z]{2})([A-Z]{2})$/, "$1-$2")
