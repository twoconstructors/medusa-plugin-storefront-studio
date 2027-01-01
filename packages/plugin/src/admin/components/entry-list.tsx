import { DocumentText } from "@medusajs/icons"
import { Button, clx, Container, Heading, Table, Text } from "@medusajs/ui"
import { use, useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom"
import { useEntries, type EntryInList, type ListedEntry } from "../lib/entries"
import {
  EditedTypeContext,
  POST,
  POST_CATEGORY,
  useTextContext,
} from "../lib/edited-type"
import { useLanguages, type Language } from "../lib/languages"
import {
  useCategoryNames,
  usePostCategories,
  type PostCategories,
} from "../lib/post-categories"
import { idsIn } from "../lib/references"
import { useSalesChannels, type SalesChannel } from "../lib/sales-channels"
import { editorPath, listPath, NEW_ENTRY, POSTS_PATH } from "../lib/sections"
import { translationStates } from "../lib/translation-status"
import { useAddressOf } from "../lib/use-address-of"
import { useEditedAt, useShortDay } from "../lib/use-edited-at"
import {
  useListQuery,
  type ListFilter,
  type ListQuery,
} from "../lib/use-list-query"
import { asShown, usePageTitle } from "../lib/use-page-title"
import { useStorefronts } from "../lib/use-storefronts"
import { CREATE_BUTTON_ID } from "./entry-editor"
import { EntryActions, type EntryDialog } from "./entry-actions"
import { DeleteDialog, UnpublishDialog } from "./entry-dialogs"
import { HomepageDialog } from "./homepage-dialog"
import { HomepageMark } from "./homepage-mark"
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
import { focusRowMenu } from "./row-menu"
import { statusColors, StatusMark } from "./status-mark"
import { TranslationsMark } from "./translations-mark"

const dialogs = {
  homepage: HomepageDialog,
  unpublish: UnpublishDialog,
  delete: DeleteDialog,
}

type OpenDialog = (entry: ListedEntry, dialog: EntryDialog) => void

/** Where the lists of the blog have texts of their own. */
const OWN_TEXTS: Record<string, string> = {
  [POST]: "posts",
  [POST_CATEGORY]: "categories",
}

/** Our texts for a list: about pages, posts, or the entries of any other type. */
const useListTexts = () => {
  const own = OWN_TEXTS[use(EditedTypeContext)]
  const context = useTextContext()
  return (key: string) =>
    own
      ? `storefrontStudio.${own}.${key}`
      : `storefrontStudio.pages.${key}${context === undefined ? "" : `_${context}`}`
}

type ListProps = {
  type: string
  /** What to call them, such as "Pages". */
  title: string
  subtitle?: string
}

/**
 * The entries of a type that have addresses: the pages, those of the blog, or those of
 * a type that the store adds. Another `type` needs another `key`.
 */
export const EntryList = (props: ListProps) => (
  <EditedTypeContext value={props.type}>
    <List {...props} />
  </EditedTypeContext>
)

const DEFAULT_ORDERS: Record<string, string> = {
  // Those without a date first, which are not published yet.
  [POST]: "-date",
  [POST_CATEGORY]: "title",
}

const List = ({ type, title, subtitle }: ListProps) => {
  const { t } = useTranslation()
  const channels = useSalesChannels()
  const languages = useLanguages()
  // For the menus of the rows, which can then say at once where a page is.
  useStorefronts()
  const isPosts = type === POST
  const categories = usePostCategories({ enabled: isPosts })
  const filters = useEntryFilters(
    channels,
    languages,
    isPosts ? categories : undefined
  )
  const orders = [
    { key: "title", label: t("storefrontStudio.pages.columns.title") },
    ...(isPosts
      ? [{ key: "date", label: t("storefrontStudio.posts.columns.date") }]
      : []),
    { key: "created_at", label: t("storefrontStudio.pages.filters.created") },
    { key: "updated_at", label: t("storefrontStudio.pages.columns.edited") },
  ]
  const list = useListQuery({ filters, orders, defaultOrder: DEFAULT_ORDERS[type] ?? "-updated_at" })
  const entries = useEntries(
    { type, ...list.request },
    { enabled: list.isReady }
  )
  // Then there is nothing to search or sort.
  const isEmpty =
    list.isReady &&
    entries.data?.count === 0 &&
    !entries.isPlaceholderData &&
    !list.isNarrowed

  // Not in the row, which can leave the list while its dialog is open.
  const [open, setOpen] = useState<{
    entry: ListedEntry
    dialog: EntryDialog
  }>()
  const Dialog = open && dialogs[open.dialog]
  const heading = useRef<HTMLDivElement>(null)

  return (
    <Container className="p-0">
      <div className="sfs-list-header">
        <div>
          <div ref={heading} tabIndex={-1} className="outline-hidden">
            <Heading>{title}</Heading>
          </div>
          {subtitle && (
            <Text size="small" leading="compact" className="text-ui-fg-muted">
              {subtitle}
            </Text>
          )}
        </div>
        {!isEmpty && (
          <CreateButton>{t("storefrontStudio.pages.create")}</CreateButton>
        )}
      </div>
      {!isEmpty && <ListBar list={list} filters={filters} orders={orders} />}
      <Entries
        list={list}
        entries={entries}
        channels={channels}
        languages={languages}
        categories={categories}
        onOpen={(entry, dialog) => setOpen({ entry, dialog })}
      />
      {Dialog && (
        <Dialog
          entry={open.entry}
          onClose={() => setOpen(undefined)}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            // The row is gone after a delete, and with some filters.
            if (!focusRowMenu(open.entry.id)) {
              heading.current?.focus()
            }
          }}
        />
      )}
    </Container>
  )
}

/** Above the list, or in the middle when there is none. */
const CreateButton = ({ children }: { children: ReactNode }) => {
  const { search } = useLocation()
  const path = listPath(use(EditedTypeContext))
  return (
    <Button size="small" variant="secondary" asChild>
      <Link
        id={CREATE_BUTTON_ID}
        to={{ pathname: `${path}/${NEW_ENTRY}`, search }}
      >
        {children}
      </Link>
    </Button>
  )
}

const NoEntries = () => {
  const { t } = useTranslation()
  const textOf = useListTexts()
  useLayoutEffect(
    () => () => {
      // Such as when the editor of the first page was closed. The button goes,
      // and the one above the list takes its place.
      if (document.activeElement?.id === CREATE_BUTTON_ID) {
        requestAnimationFrame(() =>
          document.getElementById(CREATE_BUTTON_ID)?.focus()
        )
      }
    },
    []
  )
  return (
    <EmptyList
      icon={DocumentText}
      title={t(textOf("empty.title"))}
      text={t(textOf("empty.text"))}
    >
      <CreateButton>{t(textOf("empty.create"))}</CreateButton>
    </EmptyList>
  )
}

const TRANSLATIONS = "translations"
const SALES_CHANNEL = "sales_channel_id"
const CATEGORY = "category_id"

const useEntryFilters = (
  channels: ReturnType<typeof useSalesChannels>,
  { data: known }: ReturnType<typeof useLanguages>,
  /** Only for posts. */
  categories: PostCategories | undefined
): ListFilter[] => {
  const { t } = useTranslation()
  const pageTitle = usePageTitle()
  const [params] = useSearchParams()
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
  ]
  // One that was made a moment ago can be missing in what was loaded before. The list
  // waits for it then, or it would show all posts.
  const isKnown =
    !categories?.isFetching && !categories?.isError
      ? categories?.data !== undefined
      : params
          .get(CATEGORY)
          ?.split(",")
          .every((id) => categories.data?.some((one) => one.id === id)) ??
        categories.data !== undefined
  if (categories && (!isKnown || categories.data?.length)) {
    filters.push({
      key: CATEGORY,
      label: t("storefrontStudio.posts.columns.categories"),
      type: "select",
      options: isKnown
        ? categories.data?.map(({ id, title }) => ({
            value: id,
            label: pageTitle(title),
          }))
        : undefined,
    })
  }
  // Without another language, there is nothing to translate. Without an answer,
  // the filter has no options, and the list waits if the address has it.
  if (!known || known.languages.length > 0) {
    filters.push({
      key: TRANSLATIONS,
      label: t("storefrontStudio.pages.columns.translations"),
      type: "select",
      options:
        known &&
        translationStates.map((state) => ({
          value: state,
          label: t(`storefrontStudio.pages.translations.${state}`),
        })),
    })
  }
  // The same with one sales channel, where there is nothing to choose from.
  if (!channels.data || channels.data.length > 1) {
    filters.push({
      key: SALES_CHANNEL,
      label: t("storefrontStudio.pages.filters.channel"),
      type: "select",
      options: channels.data?.map(({ id, name }) => ({
        value: id,
        label: name,
      })),
    })
  }
  filters.push(
    {
      key: "created_at",
      label: t("storefrontStudio.pages.filters.created"),
      type: "date",
    },
    {
      key: "updated_at",
      label: t("storefrontStudio.pages.columns.edited"),
      type: "date",
    }
  )
  return filters
}

const Entries = ({
  list,
  entries,
  channels,
  languages,
  categories,
  onOpen,
}: {
  list: ListQuery
  entries: ReturnType<typeof useEntries>
  channels: ReturnType<typeof useSalesChannels>
  languages: ReturnType<typeof useLanguages>
  categories: PostCategories
  onOpen: OpenDialog
}) => {
  const textOf = useListTexts()
  const { isNarrowed, waitsFor } = list
  const { data, isFetching, isPlaceholderData } = entries
  const { lastPage, isPastEnd } = useLastPage(list, entries)

  // Without the channels, a filter by one cannot be shown or trusted, and the
  // same goes for the languages.
  let failed: Failable | undefined
  let failedText = textOf("error")
  if (waitsFor.includes(SALES_CHANNEL) && channels.isError) {
    failed = channels
    failedText = "storefrontStudio.channels.error"
  } else if (waitsFor.includes(TRANSLATIONS) && languages.isError) {
    failed = languages
    failedText = "storefrontStudio.languages.error"
  } else if (waitsFor.includes(CATEGORY) && categories.isError) {
    failed = categories
    failedText = "storefrontStudio.posts.categoriesError"
  } else if (!data && entries.isError) {
    failed = entries
  }
  if (failed) {
    return <ListFailure text={failedText} failed={failed} />
  }
  // An empty list from before says nothing about the one that is on its way.
  const isUnknown = data?.count === 0 && isPlaceholderData
  // And one that waits for a filter can be there from before, without that filter.
  if (!list.isReady || !data || isUnknown || isPastEnd || channels.isPending) {
    return <ListLoading text={textOf("loading")} />
  }
  if (data.count === 0 && isNarrowed) {
    return <NoMatches />
  }
  if (data.count === 0) {
    return <NoEntries />
  }
  return (
    <div aria-busy={isFetching}>
      <div className="sfs-table-room">
        <EntryTable
          entries={data.entries}
          channels={channels.data}
          languages={languages.data?.languages}
          categories={categories}
          onOpen={onOpen}
        />
      </div>
      <ListPagination list={list} count={data.count} lastPage={lastPage} />
    </div>
  )
}

/** A column that only the lists of some types have. */
type OwnColumn = {
  key: string
  label: string
  className: string
  cell: (entry: EntryInList) => {
    content: ReactNode
    /** The whole text, where it can be cut. */
    title?: string
  }
}

/** The columns after the title, and those after the status, as they are drawn. */
const useOwnColumns = (
  type: string,
  categories: PostCategories
): { first: OwnColumn[]; last: OwnColumn[] } => {
  const { t } = useTranslation()
  const editedAt = useEditedAt()
  const shortDay = useShortDay()
  const pageTitle = usePageTitle()
  const addressOf = useAddressOf(type)
  const names = useCategoryNames(categories)
  const categoriesOf = (value: unknown): string => {
    const ids = idsIn(value)
    return ids.length === 0
      ? t("storefrontStudio.posts.noCategories")
      : // Without their names, one of them says no more than how many there are.
        names.error && !categories.data
        ? t("storefrontStudio.posts.inCategories", { count: ids.length })
        : ids.map(names.textOf).join(", ")
  }

  const text = (title: string) => ({ content: title, title })
  const address: OwnColumn = {
    key: "address",
    label: t("storefrontStudio.pages.columns.address"),
    className: "sfs-address-column",
    cell: ({ draft }) => text(draft.slug === "" ? "-" : addressOf(draft.slug)),
  }

  if (type === POST) {
    return {
      first: [
        {
          key: "categories",
          label: t("storefrontStudio.posts.columns.categories"),
          className: "sfs-address-column",
          cell: ({ draft }) => text(categoriesOf(draft.fields.categories)),
        },
      ],
      last: [
        {
          key: "date",
          label: t("storefrontStudio.posts.columns.date"),
          className: "sfs-edited-column",
          cell: ({ draft }) => {
            const date = String(draft.fields.date ?? "")
            return {
              content:
                date === "" ? (
                  <span className="text-ui-fg-muted">
                    {t("storefrontStudio.posts.noDate")}
                  </span>
                ) : (
                  <time dateTime={date}>{shortDay(date)}</time>
                ),
            }
          },
        },
      ],
    }
  }
  if (type === POST_CATEGORY) {
    return {
      first: [
        // Without the path, which is the same in all rows and would hide the rest.
        { ...address, cell: ({ draft }) => text(draft.slug === "" ? "-" : `/${draft.slug}`) },
        {
          key: "description",
          label: t("storefrontStudio.categories.columns.description"),
          className: "sfs-description-column",
          cell: ({ draft }) => text(String(draft.fields.description ?? "")),
        },
      ],
      last: [
        {
          key: "posts",
          label: t("storefrontStudio.categories.columns.posts"),
          className: "sfs-posts-column",
          cell: ({ id, draft, post_count }) => ({
            content: post_count ? (
              <Link
                to={{ pathname: POSTS_PATH, search: `?${CATEGORY}=${id}` }}
                aria-label={t("storefrontStudio.categories.postsIn", {
                  count: post_count,
                  title: pageTitle(draft.title),
                })}
                className="rounded-md outline-hidden focus-visible:shadow-borders-focus"
              >
                {post_count}
              </Link>
            ) : (
              "0"
            ),
          }),
        },
      ],
    }
  }
  return {
    first: [address],
    last: [
      {
        key: "edited",
        label: t("storefrontStudio.pages.columns.edited"),
        className: "sfs-edited-column",
        cell: ({ draft }) => ({
          content: (
            <time dateTime={draft.saved_at}>
              {editedAt(new Date(draft.saved_at))}
            </time>
          ),
        }),
      },
    ],
  }
}

/** `channels` and `languages` are missing when they could not be loaded. */
const EntryTable = ({
  entries,
  channels,
  languages,
  categories,
  onOpen,
}: {
  entries: EntryInList[]
  channels: SalesChannel[] | undefined
  languages: Language[] | undefined
  categories: PostCategories
  onOpen: OpenDialog
}) => {
  const { t } = useTranslation()
  const pageTitle = usePageTitle()
  const type = use(EditedTypeContext)
  const { first, last } = useOwnColumns(type, categories)
  const navigate = useNavigate()
  const { search } = useLocation()
  // With one sales channel, there is nothing to tell apart.
  const hasChannels = channels === undefined || channels.length > 1
  // The list has a status for each language that the store has.
  const hasLanguages = entries.some(
    ({ translation_status }) => translation_status.length > 0
  )

  const headersOf = (columns: OwnColumn[]) =>
    columns.map(({ key, label, className }) => (
      <Table.HeaderCell key={key} className={className}>
        {label}
      </Table.HeaderCell>
    ))
  const cellsOf = (columns: OwnColumn[], entry: EntryInList) =>
    columns.map(({ key, cell }) => {
      const { content, title } = cell(entry)
      return (
        <Table.Cell
          key={key}
          className={clx("sfs-wide", title !== undefined && "sfs-cut")}
          title={title}
        >
          {content}
        </Table.Cell>
      )
    })

  return (
    <Table
      className={clx(
        "sfs-table border-t",
        hasLanguages && "sfs-with-languages",
        type === POST_CATEGORY && "sfs-category-table"
      )}
    >
      <Table.Header className="sfs-wide">
        <Table.Row>
          <Table.HeaderCell className="sfs-title-column">
            {t("storefrontStudio.pages.columns.title")}
          </Table.HeaderCell>
          {headersOf(first)}
          <Table.HeaderCell className="sfs-status-column">
            {t("storefrontStudio.pages.columns.status")}
          </Table.HeaderCell>
          {hasLanguages && (
            <Table.HeaderCell className="sfs-translations-column">
              {t("storefrontStudio.pages.columns.translations")}
            </Table.HeaderCell>
          )}
          {hasChannels && (
            <Table.HeaderCell className="sfs-channels-column">
              {t("storefrontStudio.pages.columns.channels")}
            </Table.HeaderCell>
          )}
          {headersOf(last)}
          <Table.HeaderCell className="sfs-actions-column">
            <span className="sr-only">
              {t("storefrontStudio.pages.columns.actions")}
            </span>
          </Table.HeaderCell>
        </Table.Row>
      </Table.Header>
      <Table.Body>
        {entries.map((entry) => {
          const { id, status, draft, placements, translation_status } = entry
          const title = pageTitle(draft.title)
          const badge = <StatusMark status={status} />
          // The list's search and filters go along, for the way back.
          const editor = { pathname: editorPath(entry), search }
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
                  <HomepageMark placements={placements} channels={channels} />
                </div>
                <div className="sfs-narrow">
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
              {cellsOf(first, entry)}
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
              {hasChannels && (
                <ChannelsCell ids={draft.sales_channel_ids} known={channels} />
              )}
              {cellsOf(last, entry)}
              <Table.Cell className="sfs-actions-column">
                <EntryActions
                  entry={entry}
                  onEdit={() => navigate(editor)}
                  onOpen={(dialog) => onOpen(entry, dialog)}
                />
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
