import {
  ArrowLongRight,
  ArrowUturnLeft,
  PencilSquare,
  Trash,
} from "@medusajs/icons"
import {
  clx,
  Container,
  DropdownMenu,
  Heading,
  StatusBadge,
  Table,
  Text,
  toast,
} from "@medusajs/ui"
import { useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { Link, useLocation, useNavigate } from "react-router-dom"
import { useContentPermissions } from "../lib/api/content-permissions"
import { touched } from "../lib/api/query-keys"
import { linkIconOf, useLinkKinds } from "../lib/link-kinds"
import { useLinkTargets, type LinkTargets } from "../lib/api/link-targets"
import {
  deleteRedirect,
  deleteRedirects,
  findRedirectIds,
  linkOfRedirect,
  statusOf,
  useRedirects,
  withoutProtocol,
  type Redirect,
  type RedirectStatus,
} from "../lib/api/redirects"
import { useSalesChannels } from "../lib/api/sales-channels"
import { IMPORT, NEW_ENTRY, REDIRECTS_PATH } from "../lib/sections"
import {
  useListQuery,
  type ListFilter,
  type ListQuery,
} from "../lib/hooks/use-list-query"
import { useSelection, type Selection } from "../lib/hooks/use-selection"
import { ConfirmDialog } from "./confirm-dialog"
import { LinkButton } from "./link-button"
import { ListBar } from "./list-bar"
import {
  EmptyList,
  ListFailure,
  ListLoading,
  ListPagination,
  NoMatches,
  useLastPage,
} from "./list-parts"
import { MenuAction } from "./menu-action"
import { focusRowMenu, RowMenu } from "./row-menu"
import { SelectCell, SelectionBar, SelectPageCell } from "./selection"

const HEADING_ID = "sfs-redirects"
/** Of the buttons that open a drawer, by what stands in its address. */
const buttonId = (drawer: string) => `sfs-redirects-${drawer}`
/** The link of a redirect in the list. */
const linkId = (id: string) => `sfs-redirect-${id}`

/** After a drawer: to what opened it, or to the list when that is gone. */
export function focusRedirectList(opened: string): void {
  const back =
    document.getElementById(linkId(opened)) ??
    document.getElementById(buttonId(opened)) ??
    document.getElementById(HEADING_ID)
  back?.focus()
}

const SALES_CHANNEL = "sales_channel_id"

/** Old addresses, and where visitors who open them are sent. */
export const RedirectList = () => {
  const { t } = useTranslation()
  const text = (key: string) => t(`storefrontStudio.redirects.${key}`)
  const channels = useSalesChannels()
  const { kinds, nameOf } = useLinkKinds()
  const filters: ListFilter[] = [
    {
      key: "reference",
      label: text("columns.target"),
      type: "select",
      options: [...kinds, "address"].map((kind) => ({
        value: kind,
        label: nameOf(kind),
      })),
    },
  ]
  // With one sales channel, there is nothing to choose from. Without an answer, the
  // filter has no options, and the list waits if the address has it.
  if (!channels.data || channels.data.length > 1) {
    filters.push({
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
    { key: "path", label: text("columns.address") },
    { key: "created_at", label: t("storefrontStudio.pages.filters.created") },
  ]
  const list = useListQuery({ filters, orders, defaultOrder: "path" })
  const redirects = useRedirects(list.request, { enabled: list.isReady })
  // Then there is nothing to search or sort.
  const isEmpty =
    redirects.data?.count === 0 &&
    !redirects.isPlaceholderData &&
    !list.isNarrowed

  const selection = useSelection(list, redirects.data?.redirects)

  const { pathname, search } = useLocation()
  const { reasonNotTo } = useContentPermissions()
  // Not in the row, which can leave the list while its dialog is open.
  const [deleted, setDeleted] = useState<Redirect>()
  const openButton = (drawer: string, label: string) => (
    <LinkButton
      id={buttonId(drawer)}
      // The list's search and filters go along, for the way back.
      to={{ pathname: `${REDIRECTS_PATH}/${drawer}`, search }}
      reason={
        // An import also changes redirects that are there.
        drawer === IMPORT
          ? reasonNotTo("create", "update")
          : reasonNotTo("create")
      }
    >
      {label}
    </LinkButton>
  )

  return (
    <Container
      className={clx("p-0", selection.ids.length > 0 && "sfs-selecting")}
    >
      <div className="sfs-list-header">
        <div>
          <div id={HEADING_ID} tabIndex={-1} className="outline-hidden">
            <Heading>{text("title")}</Heading>
          </div>
          <Text
            size="small"
            leading="compact"
            className="sfs-redirects-text text-ui-fg-muted"
          >
            {text("text")}
          </Text>
        </div>
        {!isEmpty && (
          <div className="sfs-list-buttons">
            {openButton(IMPORT, text("import"))}
            {openButton(NEW_ENTRY, text("create"))}
          </div>
        )}
      </div>
      {!isEmpty && <ListBar list={list} filters={filters} orders={orders} />}
      <Rows
        list={list}
        redirects={redirects}
        channels={channels}
        nameOf={nameOf}
        selection={selection}
        empty={
          <EmptyList
            icon={Turn}
            title={text("empty.title")}
            text={text("empty.text")}
          >
            <div className="sfs-list-buttons">
              {openButton(IMPORT, text("empty.import"))}
              {openButton(NEW_ENTRY, text("empty.create"))}
            </div>
          </EmptyList>
        }
        onDelete={setDeleted}
      />
      <SelectionBar
        selection={selection}
        count={redirects.data?.count ?? 0}
        // A drawer has an address of its own.
        isPaused={pathname !== REDIRECTS_PATH || deleted !== undefined}
        texts="storefrontStudio.redirects.confirmDeleteSeveral"
        findAll={() => findRedirectIds(list.request)}
        remove={deleteRedirects}
        touches={touched.redirects}
        headingId={HEADING_ID}
      />
      {deleted && (
        <DeleteRedirectDialog
          redirect={deleted}
          onClose={() => setDeleted(undefined)}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            // The row is gone after a delete.
            if (!focusRowMenu(deleted.id)) {
              document.getElementById(HEADING_ID)?.focus()
            }
          }}
        />
      )}
    </Container>
  )
}

/** An arrow that turns to the right, which Medusa has to the left only. */
const Turn = (props: { "aria-hidden": true; className: string }) => (
  <ArrowUturnLeft {...props} style={{ transform: "scaleX(-1)" }} />
)

export const DeleteRedirectDialog = ({
  redirect: { id, path },
  onDone,
  onClose,
  onCloseAutoFocus,
}: {
  redirect: Redirect
  onDone?: () => void
  onClose: () => void
  onCloseAutoFocus: (event: Event) => void
}) => {
  const { t } = useTranslation()
  const text = (key: string, values = {}) =>
    t(`storefrontStudio.redirects.confirmDelete.${key}`, values)
  return (
    <ConfirmDialog
      title={text("title")}
      description={
        <p className="sfs-long">{text("text", { address: path })}</p>
      }
      action={text("confirm")}
      isDangerous
      touches={touched.redirects}
      change={() => deleteRedirect(id)}
      onDone={() => {
        toast.success(text("done"))
        onDone?.()
      }}
      onClose={onClose}
      onCloseAutoFocus={onCloseAutoFocus}
    />
  )
}

const Rows = ({
  list,
  redirects,
  channels,
  nameOf,
  selection,
  empty,
  onDelete,
}: {
  list: ListQuery
  redirects: ReturnType<typeof useRedirects>
  channels: ReturnType<typeof useSalesChannels>
  nameOf: (kind: string) => string
  selection: Selection
  empty: ReactNode
  onDelete: (redirect: Redirect) => void
}) => {
  const { t } = useTranslation()
  const { data, isError, isFetching, isPlaceholderData } = redirects
  const { lastPage, isPastEnd } = useLastPage(list, redirects)

  // Without the channels, a filter by one cannot be shown or trusted.
  if (list.waitsFor.includes(SALES_CHANNEL) && channels.isError) {
    return (
      <ListFailure text={t("storefrontStudio.channels.error")} failed={channels} />
    )
  }
  if (!data && isError) {
    return (
      <ListFailure
        text={t("storefrontStudio.redirects.error")}
        failed={redirects}
      />
    )
  }
  // An empty list from before says nothing about the one that is on its way.
  const isUnknown = data?.count === 0 && isPlaceholderData
  if (!data || isUnknown || isPastEnd || channels.isPending) {
    return <ListLoading text={t("storefrontStudio.redirects.loading")} />
  }
  if (data.count === 0) {
    return list.isNarrowed ? <NoMatches /> : empty
  }
  return (
    <div aria-busy={isFetching}>
      <div className="sfs-table-room">
        <RedirectTable
          redirects={data.redirects}
          channels={channels.data}
          nameOf={nameOf}
          selection={selection}
          onDelete={onDelete}
        />
      </div>
      <ListPagination list={list} count={data.count} lastPage={lastPage} />
    </div>
  )
}

const RedirectTable = ({
  redirects,
  channels,
  nameOf,
  selection,
  onDelete,
}: {
  redirects: Redirect[]
  channels: ReturnType<typeof useSalesChannels>["data"]
  nameOf: (kind: string) => string
  selection: Selection
  onDelete: (redirect: Redirect) => void
}) => {
  const { t } = useTranslation()
  const text = (key: string, values = {}) =>
    t(`storefrontStudio.redirects.${key}`, values)
  const navigate = useNavigate()
  const { search } = useLocation()
  const { reasonNotTo } = useContentPermissions()
  // All that the bar does with what is selected is to delete it. The menu of a row
  // says why the user may not.
  const canSelect = reasonNotTo("delete") === undefined
  const targets = useLinkTargets(redirects.map(linkOfRedirect))
  // With one sales channel, there is nothing to tell apart.
  const hasChannels =
    channels?.length !== 1 ||
    redirects.some(({ sales_channel_id }) => sales_channel_id !== null)
  const channelName = (id: string | null) =>
    id === null
      ? t("storefrontStudio.channels.all")
      : channels
        ? (channels.find((channel) => channel.id === id)?.name ??
          t("storefrontStudio.channels.deleted"))
        : t("storefrontStudio.messages.channelNotLoaded")

  return (
    <Table className="sfs-table sfs-redirect-table border-t">
      <Table.Header className="sfs-wide">
        <Table.Row>
          {canSelect && <SelectPageCell selection={selection} />}
          <Table.HeaderCell className="sfs-redirect-address">
            {text("columns.address")}
          </Table.HeaderCell>
          <Table.HeaderCell>{text("columns.target")}</Table.HeaderCell>
          {hasChannels && (
            <Table.HeaderCell className="sfs-redirect-channel">
              {text("columns.channels")}
            </Table.HeaderCell>
          )}
          <Table.HeaderCell className="sfs-redirect-status">
            {text("columns.status")}
          </Table.HeaderCell>
          <Table.HeaderCell className="sfs-actions-column">
            <span className="sr-only">
              {t("storefrontStudio.pages.columns.actions")}
            </span>
          </Table.HeaderCell>
        </Table.Row>
      </Table.Header>
      <Table.Body>
        {redirects.map((redirect) => {
          const { id, path, reference, sales_channel_id } = redirect
          const to = { pathname: `${REDIRECTS_PATH}/${id}`, search }
          const channel = channelName(sales_channel_id)
          const Icon = linkIconOf(reference ?? "address")
          const { name, kind, address } = leadsTo(redirect, targets, nameOf)
          const mark = (
            <RedirectMark
              redirect={redirect}
              targets={targets}
              channels={channels}
              nameOf={nameOf}
            />
          )
          return (
            <Table.Row key={id}>
              {canSelect && (
                <SelectCell id={id} name={path} selection={selection} />
              )}
              <Table.Cell>
                <div className="sfs-title">
                  <Link
                    id={linkId(id)}
                    to={to}
                    title={path}
                    className="sfs-cut rounded-md font-medium text-ui-fg-base outline-hidden focus-visible:shadow-borders-focus"
                  >
                    {path}
                  </Link>
                </div>
                <div className="sfs-narrow">
                  <span className="sfs-redirect-leads sfs-hint text-ui-fg-muted">
                    <ArrowLongRight aria-hidden className="shrink-0" />
                    <span className="sfs-cut">
                      {text("nameAndKind", { name, kind })}
                    </span>
                  </span>
                  {sales_channel_id !== null && (
                    <span className="sfs-hint text-ui-fg-muted">{channel}</span>
                  )}
                  <div className="sfs-marks">{mark}</div>
                </div>
              </Table.Cell>
              <Table.Cell className="sfs-wide">
                <div className="sfs-redirect-target">
                  <span aria-hidden className="flex text-ui-fg-muted">
                    <Icon />
                  </span>
                  <div className="sfs-product-text">
                    <div className="sfs-cut text-ui-fg-base" title={name}>
                      {name}
                    </div>
                    <div className="sfs-hint sfs-cut text-ui-fg-muted">
                      {address === null
                        ? kind
                        : text("kindAndAddress", { kind, address })}
                    </div>
                  </div>
                </div>
              </Table.Cell>
              {hasChannels && (
                <Table.Cell className="sfs-wide sfs-cut" title={channel}>
                  {channel}
                </Table.Cell>
              )}
              <Table.Cell className="sfs-wide">{mark}</Table.Cell>
              <Table.Cell className="sfs-actions-column">
                <RowMenu
                  rowId={id}
                  label={t("storefrontStudio.pages.actions.label", {
                    title: path,
                  })}
                >
                  {(afterwards) => (
                    <>
                      <MenuAction
                        icon={<PencilSquare />}
                        label={t("storefrontStudio.pages.actions.edit")}
                        onSelect={afterwards(() => void navigate(to))}
                      />
                      <DropdownMenu.Separator />
                      <MenuAction
                        icon={<Trash />}
                        label={t("storefrontStudio.pages.actions.delete")}
                        isDangerous
                        reason={reasonNotTo("delete")}
                        onSelect={afterwards(() => onDelete(redirect))}
                      />
                    </>
                  )}
                </RowMenu>
              </Table.Cell>
            </Table.Row>
          )
        })}
      </Table.Body>
    </Table>
  )
}

const leadsTo = (
  redirect: Redirect,
  targets: LinkTargets,
  nameOf: (kind: string) => string
): { name: string; kind: string; address: string | null } => {
  const link = linkOfRedirect(redirect)
  const kind = nameOf(redirect.reference ?? "address")
  return redirect.reference === null
    ? { name: withoutProtocol(link), kind, address: null }
    : {
        name: targets.textOf(link),
        kind,
        address: targets.find(link)?.url ?? null,
      }
}

const COLORS: Record<RedirectStatus, "green" | "orange" | "grey"> = {
  active: "green",
  live: "orange",
  liveInSome: "orange",
  offline: "orange",
  unknown: "grey",
}

const RedirectMark = ({
  redirect,
  targets,
  channels,
  nameOf,
}: {
  redirect: Redirect
  targets: LinkTargets
  channels: ReturnType<typeof useSalesChannels>["data"]
  nameOf: (kind: string) => string
}) => {
  const { t } = useTranslation()
  const target = targets.find(linkOfRedirect(redirect))
  const status = statusOf(redirect, target, channels)
  if (status === "unknown" && !target && !targets.error) {
    // It is there in a moment.
    return null
  }
  return (
    <StatusBadge className="sfs-status" color={COLORS[status]}>
      {t(`storefrontStudio.redirects.status.${status}`, {
        kind: nameOf(redirect.hidden_by?.type ?? "address"),
      })}
    </StatusBadge>
  )
}
