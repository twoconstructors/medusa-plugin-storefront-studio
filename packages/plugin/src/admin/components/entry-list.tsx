import { DocumentText } from "@medusajs/icons"
import { clx, Container, Heading, Table, Text } from "@medusajs/ui"
import { use, useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import {
  Link,
  useLocation,
  useNavigate,
  useSearchParams,
} from "react-router-dom"
import { useContentPermissions } from "../lib/api/content-permissions"
import { useEntries, type EntryInList, type ListedEntry } from "../lib/api/entries"
import { EditedTypeContext, POST, POST_CATEGORY } from "../lib/draft/edited-type"
import { useLanguages, type Language } from "../lib/api/languages"
import {
  useCategoryNames,
  usePostCategories,
  type PostCategories,
} from "../lib/api/post-categories"
import { idsIn } from "../lib/references"
import { useSalesChannels, type SalesChannel } from "../lib/api/sales-channels"
import { editorPath, listPath, NEW_ENTRY, POSTS_BY_CATEGORY, postsOf } from "../lib/sections"
import { translationStates } from "../lib/draft/translation-status"
import { useTypeTexts } from "../lib/texts/type-texts"
import { useAddressOf } from "../lib/hooks/use-address-of"
import { useEditedAt, useShortDay } from "../lib/texts/use-edited-at"
import {
  useListQuery,
  type ListFilter,
  type ListQuery,
} from "../lib/hooks/use-list-query"
import { asShown, usePageTitle } from "../lib/texts/use-page-title"
import { useStorefronts } from "../lib/api/use-storefronts"
import { CREATE_BUTTON_ID } from "./entry-editor"
import { EntryActions, type EntryDialog } from "./entry-actions"
import { DeleteDialog, UnpublishDialog } from "./entry-dialogs"
import { HomepageDialog } from "./homepage-dialog"
import { EntryPicture } from "./entry-picture"
import { HomepageMark } from "./homepage-mark"
import { LinkButton } from "./link-button"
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
import { EntryStatus, statusColors } from "./status-mark"
import { TranslationsMark } from "./translations-mark"
import { toText } from "../lib/draft/to-text"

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
  const { t } = useTranslation()
  const own = OWN_TEXTS[use(EditedTypeContext)]
  const about = useTypeTexts()
  return (key: string): string =>
    t(`storefrontStudio.${own ?? "pages"}.${key}`, own ? {} : about)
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
  const list = useListQuery({
    filters,
    orders,
    defaultOrder: DEFAULT_ORDERS[type] ?? "-updated_at",
  })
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
  const { reasonNotTo } = useContentPermissions()
  return (
    <LinkButton
      id={CREATE_BUTTON_ID}
      to={{ pathname: `${path}/${NEW_ENTRY}`, search }}
      // It is stored first, and then saved like any other.
      reason={reasonNotTo("create", "update")}
    >
      {children}
    </LinkButton>
  )
}

const NoEntries = () => {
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
      title={textOf("empty.title")}
      text={textOf("empty.text")}
    >
      <CreateButton>{textOf("empty.create")}</CreateButton>
    </EmptyList>
  )
}

const TRANSLATIONS = "translations"
const SALES_CHANNEL = "sales_channel_id"
const CATEGORY = POSTS_BY_CATEGORY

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
      : (params
          .get(CATEGORY)
          ?.split(",")
          .every((id) => categories.data?.some((one) => one.id === id)) ??
        categories.data !== undefined)
  if (categories && (!isKnown || categories.data?.length)) {
    filters.push({
      key: CATEGORY,
      label: t("storefrontStudio.posts.columns.categories"),
      type: "select",
      search: t(
        "storefrontStudio.editor.linkTarget.lists.post_category.search"
      ),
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
  const { t } = useTranslation()
  const textOf = useListTexts()
  const { isNarrowed, waitsFor } = list
  const { data, isFetching, isPlaceholderData } = entries
  const { lastPage, isPastEnd } = useLastPage(list, entries)

  // Without the channels, a filter by one cannot be shown or trusted, and the
  // same goes for the languages.
  let failed: Failable | undefined
  let failedText: string | undefined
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
    return (
      <ListFailure
        text={failedText === undefined ? textOf("error") : t(failedText)}
        failed={failed}
      />
    )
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
  cell: (entry: EntryInList) => ReactNode
}

/** What the list of a type has beside what all of them have. */
type OwnParts = {
  /** Of the table, which has the widths of its columns. */
  className?: string
  /** After the title. */
  first: OwnColumn[]
  /** After the status, the translations and the channels. */
  last: OwnColumn[]
  /** In front of the title. */
  picture?: (entry: EntryInList) => ReactNode
  /** Below the title. */
  below?: (entry: EntryInList) => string
  /** In place of it on a phone, where there are no columns. */
  belowOnPhone?: (entry: EntryInList) => string
}

const useOwnParts = (type: string, categories: PostCategories): OwnParts => {
  const { t } = useTranslation()
  const editedAt = useEditedAt()
  const shortDay = useShortDay()
  const pageTitle = usePageTitle()
  const addressOf = useAddressOf(type)
  const names = useCategoryNames(categories)
  const categoriesOf = (value: unknown): string | undefined => {
    const ids = idsIn(value)
    return ids.length === 0
      ? undefined
      : // Without their names, one of them says no more than how many there are.
        names.error && !categories.data
        ? t("storefrontStudio.posts.inCategories", { count: ids.length })
        : ids.map(names.textOf).join(", ")
  }
  const none = (key: string) => (
    <span className="text-ui-fg-muted">{t(`storefrontStudio.${key}`)}</span>
  )
  const address = ({ draft }: EntryInList) =>
    draft.slug === "" ? "-" : addressOf(draft.slug)
  const edited: OwnColumn = {
    key: "edited",
    label: t("storefrontStudio.pages.columns.edited"),
    cell: ({ draft }) => (
      <time dateTime={draft.saved_at}>
        {editedAt(new Date(draft.saved_at))}
      </time>
    ),
  }

  if (type === POST) {
    const dateOf = ({ draft }: EntryInList) => toText(draft.fields.date)
    return {
      className: "sfs-post-table",
      picture: ({ image_url }) => <EntryPicture url={image_url} />,
      below: ({ draft }) =>
        asShown(toText(draft.fields.author)) ||
        t("storefrontStudio.posts.noAuthor"),
      belowOnPhone: (entry) => {
        const date = dateOf(entry)
        return [
          date === "" ? t("storefrontStudio.posts.noDateYet") : shortDay(date),
          categoriesOf(entry.draft.fields.categories),
        ]
          .filter(Boolean)
          .join(" · ")
      },
      first: [
        {
          key: "categories",
          label: t("storefrontStudio.posts.columns.categories"),
          cell: ({ draft }) => (
            <span className="sfs-whole">
              {categoriesOf(draft.fields.categories) ??
                none("posts.noCategories")}
            </span>
          ),
        },
      ],
      last: [
        {
          key: "date",
          label: t("storefrontStudio.posts.columns.date"),
          cell: (entry) => {
            const date = dateOf(entry)
            return date === "" ? (
              none("posts.noDate")
            ) : (
              <time dateTime={date}>{shortDay(date)}</time>
            )
          },
        },
      ],
    }
  }
  if (type === POST_CATEGORY) {
    return {
      className: "sfs-category-table",
      below: address,
      first: [
        {
          key: "description",
          label: t("storefrontStudio.categories.columns.description"),
          cell: ({ draft }) => {
            const text = asShown(toText(draft.fields.description))
            return text === "" ? (
              none("categories.noDescription")
            ) : (
              <span className="sfs-image-line" title={text}>
                {text}
              </span>
            )
          },
        },
      ],
      last: [
        {
          key: "posts",
          label: t("storefrontStudio.categories.columns.posts"),
          cell: ({ id, draft, post_count }) =>
            post_count ? (
              <Link
                to={postsOf(id)}
                aria-label={t("storefrontStudio.categories.postsIn", {
                  count: post_count,
                  title: pageTitle(draft.title),
                })}
                className="sfs-posts-link text-ui-fg-base rounded-md font-medium outline-hidden focus-visible:shadow-borders-focus"
              >
                {t("storefrontStudio.categories.count", { count: post_count })}
              </Link>
            ) : (
              none("categories.noPosts")
            ),
        },
      ],
    }
  }
  if (type === "page") {
    return {
      first: [
        {
          key: "address",
          label: t("storefrontStudio.pages.columns.address"),
          cell: (entry) => (
            <span className="sfs-cut block" title={address(entry)}>
              {address(entry)}
            </span>
          ),
        },
      ],
      last: [edited],
    }
  }
  return {
    className: "sfs-entry-table",
    below: address,
    first: [],
    last: [edited],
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
  const { className, first, last, picture, below, belowOnPhone } = useOwnParts(
    type,
    categories
  )
  const navigate = useNavigate()
  const { search } = useLocation()
  // With one sales channel, there is nothing to tell apart.
  const hasChannels = channels === undefined || channels.length > 1
  // The list has a status for each language that the store has.
  const hasLanguages = entries.some(
    ({ translation_status }) => translation_status.length > 0
  )

  const headersOf = (columns: OwnColumn[]) =>
    columns.map(({ key, label }) => (
      <Table.HeaderCell key={key} className={`sfs-${key}-column`}>
        {label}
      </Table.HeaderCell>
    ))
  const cellsOf = (columns: OwnColumn[], entry: EntryInList) =>
    columns.map(({ key, cell }) => (
      <Table.Cell key={key} className="sfs-wide">
        {cell(entry)}
      </Table.Cell>
    ))

  return (
    <Table
      className={clx(
        "sfs-table border-t",
        hasLanguages && "sfs-with-languages",
        className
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
          const { id, draft, placements, translation_status } = entry
          const title = pageTitle(draft.title)
          const badge = <EntryStatus entry={entry} />
          // The list's search and filters go along, for the way back.
          const editor = { pathname: editorPath(entry), search }
          return (
            <Table.Row key={id}>
              <Table.Cell>
                <div className="sfs-entry">
                  {picture?.(entry)}
                  <div className="sfs-entry-text">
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
                      <HomepageMark
                        placements={placements}
                        channels={channels}
                      />
                    </div>
                    {below && (
                      <span
                        className={clx(
                          "sfs-hint sfs-cut text-ui-fg-muted",
                          belowOnPhone && "sfs-below"
                        )}
                        title={below(entry)}
                      >
                        {below(entry)}
                      </span>
                    )}
                    {belowOnPhone && (
                      <span className="sfs-below-phone sfs-hint text-ui-fg-muted">
                        {belowOnPhone(entry)}
                      </span>
                    )}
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
                  onEdit={() => void navigate(editor)}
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
