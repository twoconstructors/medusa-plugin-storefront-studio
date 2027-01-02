import { ListBullet, PencilSquare, Trash } from "@medusajs/icons"
import {
  clx,
  Container,
  DropdownMenu,
  Heading,
  Table,
  Text,
} from "@medusajs/ui"
import { useRef, useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { Link, useLocation, useNavigate } from "react-router-dom"
import { useContentPermissions } from "../lib/api/content-permissions"
import { useEntries, type EntryInList } from "../lib/api/entries"
import { useLanguages, type Language } from "../lib/api/languages"
import {
  MENU,
  menuPath,
  placementRole,
  placeOf,
  toKnown,
  useMenus,
  useMenuTitle,
  type KnownMenu,
  type Menus,
} from "../lib/api/menus"
import { returnFocusTo } from "../lib/return-focus"
import { settingsChannelOf } from "../lib/sections"
import { translationStates } from "../lib/draft/translation-status"
import {
  useListQuery,
  type ListFilter,
  type ListQuery,
} from "../lib/hooks/use-list-query"
import { asShown } from "../lib/texts/use-page-title"
import { ActionButton } from "./action-button"
import { CreateMenuDrawer } from "./create-menu-drawer"
import { DeleteMenuDialog } from "./delete-menu-dialog"
import { ListBar } from "./list-bar"
import {
  EmptyList,
  ListFailure,
  ListLoading,
  ListPagination,
  NoMatches,
  useLastPage,
  type Failable,
} from "./list-parts"
import { MenuAction } from "./menu-action"
import { focusRowMenu, RowMenu } from "./row-menu"
import { EntryStatus, statusColors } from "./status-mark"
import { TranslationsMark } from "./translations-mark"

const CREATE_BUTTON_ID = "sfs-create-menu"

/** The menus of every place and sales channel. */
export const MenuList = () => {
  const { t } = useTranslation()
  const known = useMenus()
  const languages = useLanguages()
  const filters = useMenuFilters(known, languages)
  const orders = [
    { key: "title", label: t("storefrontStudio.menus.columns.name") },
    { key: "created_at", label: t("storefrontStudio.pages.filters.created") },
    { key: "updated_at", label: t("storefrontStudio.pages.columns.edited") },
  ]
  const list = useListQuery({ filters, orders, defaultOrder: "title" })
  const { role, ...request } = list.request as typeof list.request & {
    role?: string | string[]
  }
  const entries = useEntries(
    {
      type: MENU,
      ...request,
      ...(role !== undefined && { role: [role].flat().map(placementRole) }),
    },
    { enabled: list.isReady }
  )
  // Then there is nothing to search or sort.
  const isEmpty =
    entries.data?.count === 0 && !entries.isPlaceholderData && !list.isNarrowed

  const navigate = useNavigate()
  const { search } = useLocation()
  const [isCreating, setCreating] = useState(false)
  // Not in the row, which can leave the list while its dialog is open.
  const [deleted, setDeleted] = useState<KnownMenu>()
  const heading = useRef<HTMLDivElement>(null)
  const { reasonNotTo } = useContentPermissions()
  const createButton = (label: string) => (
    <ActionButton
      id={CREATE_BUTTON_ID}
      variant="secondary"
      // It is empty first, and then edited.
      reason={reasonNotTo("create", "update")}
      onClick={() => setCreating(true)}
    >
      {label}
    </ActionButton>
  )

  return (
    <Container className="p-0">
      <div className="sfs-list-header">
        <div>
          <div ref={heading} tabIndex={-1} className="outline-hidden">
            <Heading>{t("storefrontStudio.menus.title")}</Heading>
          </div>
          {!isEmpty && (
            <Text size="small" leading="compact" className="text-ui-fg-muted">
              {t("storefrontStudio.menus.text")}
            </Text>
          )}
        </div>
        {!isEmpty && createButton(t("storefrontStudio.menus.create"))}
      </div>
      {!isEmpty && <ListBar list={list} filters={filters} orders={orders} />}
      <Rows
        list={list}
        entries={entries}
        known={known}
        languages={languages}
        empty={
          <EmptyList
            icon={ListBullet}
            title={t("storefrontStudio.menus.empty.title")}
            text={t("storefrontStudio.menus.empty.text")}
          >
            {createButton(t("storefrontStudio.menus.empty.create"))}
          </EmptyList>
        }
        onDelete={setDeleted}
      />
      {isCreating && (
        <CreateMenuDrawer
          known={known}
          onCreated={(id) => {
            returnFocusTo(menuPath(id))
            // The list's search and filters go along, for the way back.
            void navigate({ pathname: menuPath(id), search })
          }}
          onClose={() => setCreating(false)}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            document.getElementById(CREATE_BUTTON_ID)?.focus()
          }}
        />
      )}
      {deleted && (
        <DeleteMenuDialog
          known={known}
          menu={deleted}
          onClose={() => setDeleted(undefined)}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            // The row is gone after a delete.
            if (!focusRowMenu(deleted.id)) {
              heading.current?.focus()
            }
          }}
        />
      )}
    </Container>
  )
}

const ROLE = "role"
const TRANSLATIONS = "translations"

const useMenuFilters = (
  { places }: Menus,
  { data: languages }: ReturnType<typeof useLanguages>
): ListFilter[] => {
  const { t } = useTranslation()
  const filters: ListFilter[] = [
    {
      key: ROLE,
      label: t("storefrontStudio.menus.columns.place"),
      type: "select",
      options: places?.map(({ role, name }) => ({ value: role, label: name })),
    },
    {
      key: "status",
      label: t("storefrontStudio.pages.columns.status"),
      type: "select",
      options: Object.keys(statusColors).map((status) => ({
        value: status,
        label: t(`storefrontStudio.status.${status}`),
      })),
    },
  ]
  // Without another language, there is nothing to translate.
  if (!languages || languages.languages.length > 0) {
    filters.push({
      key: TRANSLATIONS,
      label: t("storefrontStudio.pages.columns.translations"),
      type: "select",
      options:
        languages &&
        translationStates.map((state) => ({
          value: state,
          label: t(`storefrontStudio.pages.translations.${state}`),
        })),
    })
  }
  return filters
}

const Rows = ({
  list,
  entries,
  known,
  languages,
  empty,
  onDelete,
}: {
  list: ListQuery
  entries: ReturnType<typeof useEntries>
  known: Menus
  languages: ReturnType<typeof useLanguages>
  empty: ReactNode
  onDelete: (menu: KnownMenu) => void
}) => {
  const { t } = useTranslation()
  const { isNarrowed, waitsFor } = list
  const { data, isFetching, isPlaceholderData } = entries
  const { lastPage, isPastEnd } = useLastPage(list, entries)

  let failed: Failable | undefined
  if (waitsFor.includes(ROLE) && known.error && !known.places) {
    failed = known
  } else if (waitsFor.includes(TRANSLATIONS) && languages.isError) {
    failed = languages
  } else if (!data && entries.isError) {
    failed = {
      error: entries.error,
      isFetching: entries.isFetching,
      // What the rows and their dialogs tell comes from both.
      refetch: () => Promise.all([entries.refetch(), known.refetch()]),
    }
  }
  if (failed) {
    return (
      <ListFailure text={t("storefrontStudio.menus.error")} failed={failed} />
    )
  }
  // An empty list from before says nothing about the one that is on its way.
  const isUnknown = data?.count === 0 && isPlaceholderData
  if (!data || isUnknown || isPastEnd || known.channels.isPending) {
    return <ListLoading text={t("storefrontStudio.menus.loading")} />
  }
  if (data.count === 0) {
    return isNarrowed ? <NoMatches /> : empty
  }
  return (
    <div aria-busy={isFetching}>
      <div className="sfs-table-room">
        <MenuTable
          entries={data.entries}
          known={known}
          languages={languages.data?.languages}
          onDelete={onDelete}
        />
      </div>
      <ListPagination list={list} count={data.count} lastPage={lastPage} />
    </div>
  )
}

const MenuTable = ({
  entries,
  known,
  languages,
  onDelete,
}: {
  entries: EntryInList[]
  known: Menus
  languages: Language[] | undefined
  onDelete: (menu: KnownMenu) => void
}) => {
  const { t } = useTranslation()
  const text = (key: string) => t(`storefrontStudio.menus.columns.${key}`)
  const menuTitle = useMenuTitle()
  const navigate = useNavigate()
  const { search } = useLocation()
  const { reasonNotTo } = useContentPermissions()
  // With one sales channel, there is nothing to tell apart.
  const hasUsers =
    known.channels.data?.length !== 1 ||
    entries.some((entry) => settingsChannelOf(entry) !== null)
  const hasLanguages = entries.some(
    ({ translation_status }) => translation_status.length > 0
  )

  return (
    <Table
      className={clx(
        "sfs-table sfs-menu-table border-t",
        hasLanguages && "sfs-with-languages"
      )}
    >
      <Table.Header className="sfs-wide">
        <Table.Row>
          <Table.HeaderCell>{text("name")}</Table.HeaderCell>
          <Table.HeaderCell className="sfs-address-column">
            {text("place")}
          </Table.HeaderCell>
          {hasUsers && (
            <Table.HeaderCell className="sfs-users-column">
              {text("usedBy")}
            </Table.HeaderCell>
          )}
          <Table.HeaderCell className="sfs-items-column">
            {text("items")}
          </Table.HeaderCell>
          <Table.HeaderCell className="sfs-status-column">
            {t("storefrontStudio.pages.columns.status")}
          </Table.HeaderCell>
          {hasLanguages && (
            <Table.HeaderCell className="sfs-translations-column">
              {t("storefrontStudio.pages.columns.translations")}
            </Table.HeaderCell>
          )}
          <Table.HeaderCell className="sfs-actions-column">
            <span className="sr-only">
              {t("storefrontStudio.pages.columns.actions")}
            </span>
          </Table.HeaderCell>
        </Table.Row>
      </Table.Header>
      <Table.Body>
        {entries.map((entry) => {
          const { id, draft, translation_status } = entry
          const title = menuTitle(draft.title)
          const place = known.placeName(placeOf(entry))
          const channelId = settingsChannelOf(entry)
          const user = known.userName(channelId)
          const badge = <EntryStatus entry={entry} />
          // The list's search and filters go along, for the way back.
          const editor = { pathname: menuPath(id), search }
          return (
            <Table.Row key={id}>
              <Table.Cell>
                <div className="sfs-title">
                  <Link
                    to={editor}
                    title={title}
                    className={clx(
                      "sfs-cut rounded-md outline-hidden focus-visible:shadow-borders-focus",
                      asShown(draft.title) === ""
                        ? "text-ui-fg-muted"
                        : "text-ui-fg-base font-medium"
                    )}
                  >
                    {title}
                  </Link>
                </div>
                <div className="sfs-narrow">
                  <span className="sfs-hint text-ui-fg-muted">
                    {hasUsers ? `${place}, ${user}` : place}
                  </span>
                  <div className="sfs-marks">
                    {badge}
                    <TranslationsMark
                      status={translation_status}
                      languages={languages}
                      isInColumn={false}
                    />
                  </div>
                </div>
              </Table.Cell>
              <Table.Cell className="sfs-wide sfs-cut" title={place}>
                {place}
              </Table.Cell>
              {hasUsers && (
                <Table.Cell className="sfs-wide sfs-users">{user}</Table.Cell>
              )}
              <Table.Cell className="sfs-wide">
                {draft.item_count ?? 0}
              </Table.Cell>
              <Table.Cell className="sfs-wide">{badge}</Table.Cell>
              {hasLanguages && (
                <Table.Cell className="sfs-wide">
                  {translation_status.length > 0 ? (
                    <TranslationsMark
                      status={translation_status}
                      languages={languages}
                      isInColumn
                    />
                  ) : (
                    // Nobody knows it for a draft that the plugin did not write.
                    "-"
                  )}
                </Table.Cell>
              )}
              <Table.Cell className="sfs-actions-column">
                <RowMenu
                  rowId={id}
                  label={t("storefrontStudio.pages.actions.label", { title })}
                >
                  {(afterwards) => (
                    <>
                      <MenuAction
                        icon={<PencilSquare />}
                        label={t("storefrontStudio.pages.actions.edit")}
                        onSelect={afterwards(() => void navigate(editor))}
                      />
                      <DropdownMenu.Separator />
                      <MenuAction
                        icon={<Trash />}
                        label={t("storefrontStudio.pages.actions.delete")}
                        isDangerous
                        reason={reasonNotTo("delete")}
                        onSelect={afterwards(() => onDelete(toKnown(entry)))}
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
