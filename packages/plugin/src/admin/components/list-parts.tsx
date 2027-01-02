import { NoResults } from "@medusajs/dashboard/components"
import { ExclamationCircle } from "@medusajs/icons"
import { Button, clx, Skeleton, Table, Text } from "@medusajs/ui"
import type { UseQueryResult } from "@tanstack/react-query"
import {
  useEffect,
  useEffectEvent,
  type ComponentType,
  type ReactNode,
} from "react"
import { useTranslation } from "react-i18next"
import { useErrorText } from "../lib/texts/use-error-text"
import type { ListQuery } from "../lib/hooks/use-list-query"

/** In pixels, for what is said when the list cannot be loaded. */
const EMPTY_HEIGHT = 240

/** What can be loaded again when it failed. */
export type Failable = Pick<UseQueryResult, "error" | "isFetching"> & {
  refetch: () => unknown
}

/** The first time, before there is anything to show. */
export const ListLoading = ({ text }: { text: string }) => {
  return (
    <div role="status" className="flex flex-col gap-y-2 px-6 py-4">
      <span className="sr-only">{text}</span>
      {Array.from({ length: 6 }, (_, index) => (
        <Skeleton key={index} style={{ height: 32 }} />
      ))}
    </div>
  )
}

/**
 * When there is nothing at all yet. Medusa's `NoRecords` cannot have the sizes and
 * spaces that were drawn.
 */
export const EmptyList = ({
  icon: Icon,
  title,
  text,
  children,
}: {
  icon: ComponentType<{ "aria-hidden": true; className: string }>
  title: string
  text: string
  /** What makes the first one, if that can be done here. */
  children?: ReactNode
}) => (
  <div className="sfs-no-pages border-t">
    <Icon aria-hidden className="text-ui-fg-muted" />
    <div className="flex flex-col">
      <h2 className="txt-compact-small-plus text-ui-fg-base">{title}</h2>
      <Text size="small" leading="compact" className="text-ui-fg-muted">
        {text}
      </Text>
    </div>
    {children}
  </div>
)

/** In place of a list that could not be loaded. */
export const ListFailure = ({
  text,
  reason,
  failed: { error, isFetching, refetch },
}: {
  text: string
  /** When more is known than the error itself says. */
  reason?: string
  failed: Failable
}) => {
  const { t } = useTranslation()
  const errorText = useErrorText()
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center gap-y-4 border-t px-6"
      style={{ minHeight: EMPTY_HEIGHT, textAlign: "center" }}
    >
      <div className="flex flex-col items-center gap-y-1">
        <ExclamationCircle className="text-ui-fg-subtle" />
        <Text size="small" leading="compact" weight="plus">
          {text}
        </Text>
        <Text size="small" className="text-ui-fg-muted">
          {reason ?? errorText(error)}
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

/** When a search or filters leave nothing. */
export const NoMatches = () => {
  const { t } = useTranslation()
  return (
    <div role="status" className="border-t">
      <NoResults
        title={t("storefrontStudio.list.noResults.title")}
        message={t("storefrontStudio.list.noResults.text")}
      />
    </div>
  )
}

/**
 * The last page of a list. An address that is past it, such as an old link, is
 * changed to it.
 */
export function useLastPage(
  { pageIndex, pageSize, goToPage }: ListQuery,
  {
    data,
    isPlaceholderData,
  }: { data: { count: number } | undefined; isPlaceholderData: boolean }
): { lastPage: number; isPastEnd: boolean } {
  const lastPage = data ? Math.max(Math.ceil(data.count / pageSize) - 1, 0) : 0
  const isPastEnd =
    data !== undefined && !isPlaceholderData && pageIndex > lastPage
  const goToLast = useEffectEvent(() => goToPage(lastPage, { replace: true }))
  useEffect(() => {
    if (isPastEnd) {
      goToLast()
    }
  }, [isPastEnd])
  return { lastPage, isPastEnd }
}

/** Below a list: how much there is, and the way through its pages. */
export const ListPagination = ({
  list: { pageIndex, pageSize, goToPage },
  count,
  lastPage,
}: {
  list: ListQuery
  count: number
  lastPage: number
}) => {
  const { t } = useTranslation()
  return (
    <Table.Pagination
      className={clx("sfs-pagination", lastPage === 0 && "sfs-only-page")}
      count={count}
      pageSize={pageSize}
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
  )
}
