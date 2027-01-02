import {
  History as HistoryIcon,
  Link as LinkIcon,
  PencilSquare,
  Plus,
  Text,
  Trash,
} from "@medusajs/icons"
import { Badge, Container, DropdownMenu, Heading, Skeleton } from "@medusajs/ui"
import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { useLocation, useNavigate } from "react-router-dom"
import type { ContentError, DefinitionDescription } from "../../definitions"
import { countTexts, type TextCounts } from "../../definitions/translation-counts"
import { MAX_ITEMS } from "../../definitions/items"
import { parseTarget } from "../../definitions/links"
import {
  itemsOf,
  keyNear,
  newItem,
  type EditedItem,
} from "../lib/draft/blocks"
import { useContentPermissions } from "../lib/api/content-permissions"
import { itemDefinition } from "../lib/texts/definitions"
import {
  itemPath,
  keyOfItemAt,
  localeOf,
  ownFieldPath,
} from "../lib/draft/draft-parts"
import type { Undone } from "../lib/draft/draft-store"
import { EditedTypeContext } from "../lib/draft/edited-type"
import {
  deleteForGood,
  sendDraft,
  useLastPublisher,
  useOpenedEntry,
  type Entry,
  type OpenedEntry,
} from "../lib/api/entries"
import type { Language } from "../lib/api/languages"
import { useLinkTargets, type LinkTargets } from "../lib/api/link-targets"
import {
  ITEMS,
  menuAt,
  MENU,
  toKnown,
  useKnownAs,
  useMenus,
  useMenuTitle,
  type KnownMenu,
  type Menus,
} from "../lib/api/menus"
import {
  aboveOf,
  branchAt,
  itemsWith,
  rowsOf,
  type Row,
} from "../lib/draft/menu-tree"
import { iconOf, kindKey, useLinkKinds } from "../lib/link-kinds"
import {
  LABEL,
  hiddenBy,
  LINK,
  linkIn,
  linksOf,
  namedItem,
  nameIn,
} from "../lib/texts/menu-names"
import { shownPath, type Place } from "../lib/draft/places"
import { takeReturnedFocus } from "../lib/return-focus"
import { markOf } from "../lib/schedule"
import { MENUS_PATH } from "../lib/sections"
import { useTextsOf } from "../lib/texts/type-texts"
import { useContentErrorText } from "../lib/texts/use-content-error-text"
import { useEditedAt, useWordList } from "../lib/texts/use-edited-at"
import { useEditorLanguages } from "../lib/hooks/use-editor-languages"
import { useNextFocus } from "../lib/hooks/use-next-focus"
import { LanguagesContext } from "../lib/texts/use-readable"
import { ActionButton } from "./action-button"
import { AskPrompt } from "./ask-prompt"
import { DeleteMenuDialog } from "./delete-menu-dialog"
import { DraftFields } from "./draft-fields"
import {
  EditorDialogs,
  EditorNotices,
  LastStep,
  useDraftEditor,
} from "./draft-editor"
import {
  LanguageChoice,
  LanguageNotices,
  useEditedLanguage,
} from "./edited-language"
import { PublishButton, SaveProgress } from "./editor-header"
import { ErrorHint, focusOn, focusUndone } from "./form-field"
import { LiveMessage } from "./live-message"
import { LoadFailure } from "./load-failure"
import { MenuAction } from "./menu-action"
import {
  MenuItemDrawer,
  MenuItemTranslation,
  type ItemValues,
  type UnsavedItem,
} from "./menu-item-drawer"
import { itemEditButton, MenuTree } from "./menu-tree"
import { NamesAgain } from "./names-failure"
import { PublishSummary } from "./publish-summary"
import { ScheduleCard } from "./schedule-card"
import { RenameMenuDialog } from "./rename-menu-dialog"
import { RestoredMessage, RestoreQuestion, useRestore } from "./restore"
import { focusRowMenu, RowMenu } from "./row-menu"
import { SettingsHistory } from "./settings-history"
import { StatusMark } from "./status-mark"
import { LeftToDo, type Translating } from "./translation-fields"

const ADD_ITEM_ID = "sfs-add-menu-item"
/** Of the menu with what is done with all of it. */
const ACTIONS_ID = "menu"

const withoutLinks = (translations: EditedItem["translations"]) =>
  Object.fromEntries(
    Object.entries(translations).map(([locale, { [LINK]: _link, ...texts }]) => [
      locale,
      texts,
    ])
  )

const sendMenu = sendDraft(MENU)

/**
 * One menu: where it is used, and its items as a tree. It is a page of its own, with the
 * drafts and the publish of the page editor. Another `id` needs another `key`.
 */
export const MenuEditor = ({ id }: { id: string }) => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { search } = useLocation()
  const opened = useOpenedEntry(MENU, id)

  if (opened.data) {
    return (
      <EditedTypeContext value={MENU}>
        <Editor opened={opened.data} />
      </EditedTypeContext>
    )
  }
  return (
    <Container className="p-0">
      <div className="sfs-settings-header">
        <Heading>{t("storefrontStudio.menus.title")}</Heading>
      </div>
      {opened.isError ? (
        <div className="sfs-settings-failure border-t">
          <LoadFailure
            texts="storefrontStudio.menus.editor"
            error={opened.error}
            isFetching={opened.isFetching}
            onRetry={() => void opened.refetch()}
            onClose={() =>
              void navigate({ pathname: MENUS_PATH, search }, { replace: true })
            }
          />
        </div>
      ) : (
        <div role="status" className="sfs-settings-group border-t">
          <span className="sr-only">
            {t("storefrontStudio.menus.editor.loading")}
          </span>
          <Skeleton style={{ height: 285 }} />
        </div>
      )}
    </Container>
  )
}

type Asked =
  | { kind: "rename" | "delete" | "add" | "history" }
  /** With the path of the text to begin with, if it is about one. */
  | { kind: "edit"; key: string; path?: string }
  | { kind: "remove"; key: string }

const Editor = ({ opened }: { opened: OpenedEntry }) => {
  const { t } = useTranslation()
  const text = (key: string, values: Record<string, unknown> = {}) =>
    t(`storefrontStudio.menus.editor.${key}`, values)
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  const { definition, blockTypes } = opened
  const menus = useMenus()
  const menuTitle = useMenuTitle()
  const known = useEditorLanguages()
  const { languages, nameOf: languageName, context: languagesContext } = known
  const { locales: codes } = languagesContext
  /** What is open over the page. */
  const [asked, setOpened] = useState<Asked>()
  const [unsaved, setUnsaved] = useState<UnsavedItem>({})
  const setAsked = (asked: Asked | undefined) => {
    setUnsaved({})
    setOpened(asked)
  }
  const setNextFocus = useNextFocus()

  /** One in a language that cannot be chosen is above the items of the original. */
  const showLanguage = (locale: string | undefined) =>
    setLocale(
      locale !== undefined && codes.includes(locale) ? locale : undefined
    )
  const goToUndone = ({ path, before, after }: Undone) => {
    const key = keyOfItemAt(path)
    showLanguage(localeOf(path))
    if (key === undefined) {
      // The name, or the switch of a language, which is only in the summary.
      setTarget({ focus: () => focusUndone(path) })
      return
    }
    // One that is gone leaves the focus to the one in its place.
    const next = keyNear(key, itemsOf(before, ITEMS), itemsOf(after, ITEMS))
    setTarget({
      focus: () =>
        focusOn(
          (next === undefined ? null : itemEditButton(next)) ??
            document.getElementById(ADD_ITEM_ID)
        ),
    })
  }
  const goTo = (place: Place) => {
    const { item, locale } = place
    showLanguage(locale)
    if (item) {
      setAsked({ kind: "edit", key: item.key, path: shownPath(place) })
    } else {
      setTarget({
        focus: () => focusOn(document.getElementById(ADD_ITEM_ID)),
      })
    }
  }
  const editor = useDraftEditor({
    opened,
    send: sendMenu,
    codes,
    isSwitchedInSummary: codes.length > 0,
    onRefused: () =>
      setOpened((asked) => (asked?.kind === "history" ? undefined : asked)),
    onUndone: goToUndone,
  })
  const { store, state, errors, isInert, setTarget } = editor
  const { entry, content, progress } = state
  const { isReadOnly } = editor
  const { reasonNotTo } = useContentPermissions()
  const edited = useEditedLanguage(editor, known)
  const { language, setLocale, translating } = edited
  const restore = useRestore(editor, {
    onBegin: () => setAsked(undefined),
    onRestored: () => setTarget({ focus: () => focusRowMenu(ACTIONS_ID) }),
  })

  useEffect(() => {
    if (takeReturnedFocus(pathname)) {
      document.getElementById(ADD_ITEM_ID)?.focus()
    }
  }, [pathname])

  // The one that was opened: a menu is created before.
  const saved = entry ?? opened.entry
  const menu = saved && {
    ...toKnown(saved),
    // As it is on the screen.
    title: content.title,
  }
  useKnownAs(menu, menus.menus)

  const items = itemsOf(content, ITEMS)
  const names = useLinkTargets(items.flatMap((item) => linksOf(namedItem(item))))

  const listField = definition.fields.find(({ name }) => name === ITEMS)
  if (!saved || !menu || !listField) {
    return null
  }
  const title = menuTitle(content.title)
  const place = menus.placeName(menu.place)
  const depthField = listField.depth_field ?? "depth"
  const listPath = ownFieldPath(ITEMS)
  const rows = rowsOf(items, depthField)
  const itemType = itemDefinition(definition, listField)

  /** In the language of the form. */
  const itemNameOf = (item: EditedItem): string => {
    const named = namedItem(item)
    const visitors = { locale: language?.code }
    const link = linkIn(named, names, visitors)
    return (
      nameIn(named, names, visitors) ||
      (link && names.textOf(link)) ||
      text("items.unnamed")
    )
  }

  const statusOf = (item: EditedItem, locale: string) =>
    countTexts(
      { title: "", slug: "", fields: { [ITEMS]: [item] }, blocks: [] },
      [locale],
      { type: definition, blockTypes }
      // One for each language that is asked for.
    )[0]!

  const change = (update: (items: EditedItem[]) => EditedItem[], key: string) =>
    store.changeItems(listPath, update, itemPath(listPath, key))
  const saveItem = (key: string | undefined, { label, link }: ItemValues) => {
    if (key === undefined) {
      const item = newItem(itemType)
      item.fields = { ...item.fields, [LABEL]: label, [LINK]: link }
      change((items) => [...items, item], item.key)
      setNextFocus(() => itemEditButton(item.key))
    } else {
      change(
        (items) =>
          items.map((item) =>
            item.key === key
              ? {
                  ...item,
                  fields: { ...item.fields, [LABEL]: label, [LINK]: link },
                  // A heading is one in every language.
                  ...(link === "" && {
                    translations: withoutLinks(item.translations),
                  }),
                }
              : item
          ),
        key
      )
    }
    setAsked(undefined)
  }
  const branchKeys = (key: string) =>
    new Set(branchAt(rows, key)?.own.map(({ item }) => item.key))
  const without = (key: string) => {
    const gone = branchKeys(key)
    return (items: EditedItem[]) => items.filter(({ key }) => !gone.has(key))
  }
  const removeItem = (key: string) => {
    const gone = branchKeys(key)
    const index = rows.findIndex(({ item }) => item.key === key)
    const neighbour = rows[index + gone.size] ?? rows[index - 1]
    change(without(key), key)
    setAsked(undefined)
    setNextFocus(() =>
      neighbour
        ? itemEditButton(neighbour.item.key)
        : document.getElementById(ADD_ITEM_ID)
    )
  }

  const openedItem =
    asked && "key" in asked
      ? items.find(({ key }) => key === asked.key)
      : undefined
  const channelContext = menu.channelId === null ? undefined : "channel"
  const goesLive = text("goesLive", {
    place,
    channel: menus.userName(menu.channelId),
    context: channelContext,
  })
  const doneText = text("live", { title })

  return (
    <LanguagesContext value={languagesContext}>
      <div
        className="sfs-menu-editor sfs-draft outline-hidden"
        // For the focus after a dialog, when what had it is gone.
        tabIndex={-1}
        onFocusCapture={edited.onFocusCapture}
      >
        <Container className="p-0">
          <div className="sfs-settings-header">
            <div className="sfs-settings-title">
              <Heading className="sfs-menu-name">{title}</Heading>
              <StatusMark mark={markOf(saved)} />
            </div>
            <SaveProgress state={state} className="sfs-settings-progress" />
            <LanguageChoice editor={editor} known={known} edited={edited} />
            <PublishButton
              state={state}
              reason={editor.reason}
              isPreparing={editor.isPreparing}
              doneText={doneText}
              onPublish={editor.openSummary}
            />
            <RowMenu rowId={ACTIONS_ID} label={text("actions.label")}>
              {(afterwards) => (
                <>
                  <MenuAction
                    icon={<PencilSquare />}
                    label={text("actions.rename")}
                    reason={reasonNotTo("update")}
                    onSelect={afterwards(() => setAsked({ kind: "rename" }))}
                  />
                  <MenuAction
                    icon={<HistoryIcon />}
                    label={t("storefrontStudio.editor.tabs.history")}
                    onSelect={afterwards(() => setAsked({ kind: "history" }))}
                  />
                  <DropdownMenu.Separator />
                  <MenuAction
                    icon={<Trash />}
                    label={text("actions.delete")}
                    isDangerous
                    reason={reasonNotTo("delete")}
                    onSelect={afterwards(() => setAsked({ kind: "delete" }))}
                  />
                </>
              )}
            </RowMenu>
          </div>
          <div className="sfs-settings-notices">
            <EditorNotices
              editor={editor}
              languageName={languageName}
              onGoTo={goTo}
              onRestoreAgain={restore.restoreAgain}
            />
            <ScheduleCard editor={editor} />
            <LanguageNotices
              editor={editor}
              known={known}
              edited={edited}
              onGoTo={goTo}
            />
          </div>
          <Facts entry={saved} menu={menu} known={menus} />
        </Container>
        <Container className="p-0">
          {/* What is said of a drag in one language stays there. */}
          <div key={language?.code} inert={isInert}>
            <DraftFields isReadOnly={isReadOnly}>
              <div className="sfs-menu-header">
                <div>
                  <Heading level="h2">{text("items.title")}</Heading>
                  {!language && (
                    <p className="text-ui-fg-muted">{text("items.text")}</p>
                  )}
                </div>
                {!language && (
                  <ActionButton
                    id={ADD_ITEM_ID}
                    variant="secondary"
                    reason={
                      items.length >= MAX_ITEMS
                        ? t("storefrontStudio.editor.items.full", {
                            count: MAX_ITEMS,
                          })
                        : undefined
                    }
                    onClick={() => setAsked({ kind: "add" })}
                  >
                    <Plus aria-hidden />
                    {text("items.add")}
                  </ActionButton>
                )}
              </div>
              <Items
                rows={rows}
                itemType={itemType}
                translating={translating}
                statusOf={statusOf}
                listPath={listPath}
                errors={errors}
                names={names}
                nameOf={itemNameOf}
                menu={menu}
                known={menus}
                currentKey={asked?.kind === "edit" ? asked.key : undefined}
                onMove={(moved, key) =>
                  change(() => itemsWith(moved, depthField), key)
                }
                onEdit={(key) => setAsked({ kind: "edit", key })}
                onRemove={(key) => setAsked({ kind: "remove", key })}
              />
            </DraftFields>
          </div>
        </Container>
        <div aria-live="polite" className="sr-only">
          <LastStep editor={editor} languageName={languageName} />
          <RestoredMessage editor={editor} restore={restore} />
        </div>
        {progress === "live" && <LiveMessage title={doneText} />}
        <EditorDialogs
          editor={editor}
          languageName={languageName}
          onLoad={({ entry }) => store.replace(entry)}
        >
          {entry && editor.isReviewing && (
            <PublishSummary
              title={text("publish", { title })}
              entry={entry}
              content={content}
              definition={definition}
              blockTypes={blockTypes}
              languages={languages}
              status={edited.statuses}
              languageName={languageName}
              visibility={goesLive}
              times={editor.times}
              canEnd={editor.canEnd}
              onPublish={editor.publish}
              onClose={() => editor.setReviewing(false)}
            />
          )}
          {asked?.kind === "history" && (
            <SettingsHistory
              editor={editor}
              restore={restore}
              languageName={languageName}
              focusAfter={() => focusRowMenu(ACTIONS_ID)}
              onClose={() => setAsked(undefined)}
            />
          )}
          <RestoreQuestion restore={restore} />
          {asked?.kind === "edit" && openedItem && translating && languages && (
            <MenuItemTranslation
              item={openedItem}
              listPath={listPath}
              translating={translating}
              languages={languages}
              focusPath={asked.path}
              onClose={() => setAsked(undefined)}
              onCloseAutoFocus={(event) => {
                event.preventDefault()
                itemEditButton(openedItem.key)?.focus()
              }}
            />
          )}
          {!translating &&
            (asked?.kind === "add" || (asked?.kind === "edit" && openedItem)) && (
            <MenuItemDrawer
              item={openedItem}
              listPath={listPath}
              errors={errors}
              languages={languages}
              unsaved={unsaved}
              onTyped={(typed) =>
                setUnsaved((unsaved) => ({ ...unsaved, ...typed }))
              }
              onSave={(values) => saveItem(openedItem?.key, values)}
              onRemove={
                openedItem &&
                (() => setAsked({ kind: "remove", key: openedItem.key }))
              }
              onClose={() => setAsked(undefined)}
              onCloseAutoFocus={(event) => {
                event.preventDefault()
                // The question that the drawer has opened, or a new item, has it.
                if (openedItem && document.activeElement === document.body) {
                  itemEditButton(openedItem.key)?.focus()
                } else if (document.activeElement === document.body) {
                  document.getElementById(ADD_ITEM_ID)?.focus()
                }
              }}
            />
          )}
          {asked?.kind === "remove" && openedItem && (
            <RemoveQuestion
              name={itemNameOf(openedItem)}
              below={branchKeys(openedItem.key).size - 1}
              isForGood={store.willItemsBeForGood(
                listPath,
                without(openedItem.key)
              )}
              focusAfter={() => itemEditButton(openedItem.key)}
              onCancel={() => setAsked(undefined)}
              onConfirm={() => removeItem(openedItem.key)}
            />
          )}
          {asked?.kind === "rename" && (
            <RenameMenuDialog
              title={content.title}
              onRename={(title) => store.change({ title })}
              onClose={() => setAsked(undefined)}
              onCloseAutoFocus={(event) => {
                event.preventDefault()
                focusRowMenu(ACTIONS_ID)
              }}
            />
          )}
          {asked?.kind === "delete" && (
            <DeleteMenu
              known={menus}
              menu={menu}
              editor={editor}
              onDeleted={() =>
                void navigate(
                  { pathname: MENUS_PATH, search },
                  { replace: true }
                )
              }
              onClose={() => setAsked(undefined)}
            />
          )}
        </EditorDialogs>
      </div>
    </LanguagesContext>
  )
}

/** Where the menu is used, and when it was published. */
const Facts = ({
  entry: { id, published_at },
  menu: { place, channelId },
  known,
}: {
  entry: Entry
  menu: KnownMenu
  known: Menus
}) => {
  const { t } = useTranslation()
  const text = (key: string, values: Record<string, unknown> = {}) =>
    t(`storefrontStudio.menus.editor.used.${key}`, values)
  const editedAt = useEditedAt()
  const publisher = useLastPublisher(id, published_at)
  const date = published_at && editedAt(new Date(published_at))
  const facts = [
    { label: text("place"), value: known.placeName(place) },
    // With one sales channel, there is nothing to tell apart.
    ...(known.channels.data?.length === 1 && channelId === null
      ? []
      : [{ label: text("usedBy"), value: known.userName(channelId) }]),
    {
      label: text("lastPublished"),
      value: !date
        ? text("never")
        : publisher
          ? text("by", { date, name: publisher })
          : date,
    },
  ]
  return (
    <dl className="sfs-menu-facts border-t">
      {facts.map(({ label, value }) => (
        <div key={label}>
          <dt className="text-ui-fg-muted">{label}</dt>
          <dd className="font-medium">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

const Items = ({
  rows,
  itemType,
  translating,
  statusOf,
  listPath,
  errors,
  names,
  nameOf,
  menu,
  known,
  currentKey,
  onMove,
  onEdit,
  onRemove,
}: {
  rows: Row[]
  /** Of an item. */
  itemType: DefinitionDescription
  /** Missing for the original. */
  translating: Translating | undefined
  /** How far the texts of an item are translated. */
  statusOf: (item: EditedItem, locale: string) => TextCounts
  listPath: string
  /** By path. */
  errors: Record<string, ContentError>
  names: LinkTargets
  nameOf: (item: EditedItem) => string
  menu: KnownMenu
  known: Menus
  currentKey: string | undefined
  onMove: (rows: Row[], key: string) => void
  onEdit: (key: string) => void
  onRemove: (key: string) => void
}) => {
  const { t } = useTranslation()
  const text = (key: string) => t(`storefrontStudio.menus.editor.items.${key}`)
  const language = translating?.language
  const whyHidden = useHiddenReason(menu, known, names, language)
  const kinds = useLinkKinds()
  const errorText = useContentErrorText([])
  const itemOf = (key: string) => rows.find(({ item }) => item.key === key)?.item
  const nameAt = (key: string) => {
    const item = itemOf(key)
    return item ? nameOf(item) : ""
  }

  if (rows.length === 0) {
    return (
      <div className="sfs-menu-empty border-t">
        <p className="txt-compact-small-plus">{text("empty")}</p>
        <p className="text-ui-fg-muted">{text("emptyText")}</p>
      </div>
    )
  }
  /** What is wrong with an item, in the language of the form. */
  const errorsOf = ({ key }: EditedItem): string[] => {
    const start = `${itemPath(listPath, key)}.`
    return Object.entries(errors)
      .filter(
        ([path]) => path.startsWith(start) && localeOf(path) === language?.code
      )
      .map(([path, error]) => {
        const field = itemType.fields.find(({ name }) =>
          path.endsWith(`.${name}`)
        )
        return errorText(error, { label: field?.label, kind: field?.kind })
      })
  }

  return (
    <>
      <MenuTree
        rows={rows}
        nameOf={nameAt}
        isOff={language !== undefined}
        currentKey={currentKey}
        onMove={onMove}
        onEdit={onEdit}
        onRemove={onRemove}
      >
        {({ item }) => {
          const link = linkIn(namedItem(item), names, { locale: language?.code })
          const reasons = [
            whyHidden(item),
            ...aboveOf(rows, item.key).map((key) => {
              const above = itemOf(key)
              return above && whyHidden(above, nameAt(key))
            }),
          ]
          // One that is hidden from all visitors is not said to be so for some.
          const hidden = (
            reasons.find((reason) => reason?.isForAll) ?? reasons.find(Boolean)
          )?.text
          const target = parseTarget(link)
          const Icon = target
            ? iconOf(target.kind)
            : link === ""
              ? Text
              : LinkIcon
          const problems = errorsOf(item)
          return (
            <div className="sfs-menu-item">
              <div className="sfs-menu-item-text">
                <span className="txt-compact-small-plus">{nameOf(item)}</span>
                <span className="sfs-hint text-ui-fg-muted">
                  {link === ""
                    ? text("heading")
                    : target
                      ? (names.find(link)?.locales[language?.code ?? ""]?.url ??
                        names.find(link)?.url ??
                        "")
                      : link}
                </span>
                {problems.length > 0 && (
                  <ErrorHint id={`${item.key}-error`}>
                    {problems.join(" ")}
                  </ErrorHint>
                )}
              </div>
              <div className="sfs-menu-item-marks">
                {translating && (
                  <LeftToDo
                    translating={translating}
                    ownerKey={item.key}
                    status={statusOf(item, translating.language.code)}
                  />
                )}
                {hidden && (
                  <Badge size="2xsmall" color="orange">
                    {hidden}
                  </Badge>
                )}
                <Badge size="2xsmall" className="sfs-menu-kind">
                  <Icon aria-hidden />
                  {link === ""
                    ? text("headingBadge")
                    : kinds.nameOf(target?.kind ?? "address")}
                </Badge>
              </div>
            </div>
          )
        }}
      </MenuTree>
      {names.error && (
        <div className="sfs-menu-footer border-t">
          <NamesAgain
            text={t("storefrontStudio.editor.linkTarget.namesFailed")}
            names={names}
            fieldId={ADD_ITEM_ID}
          />
        </div>
      )}
      <p className="sfs-menu-footer border-t text-ui-fg-muted">
        {text("footer")}
      </p>
    </>
  )
}

/** The most channels that are named in a row. */
const NAMED = 2

/**
 * Why visitors do not get an item: for all of them, or in some channels.
 * In a language, also whether it is switched off there.
 */
function useHiddenReason(
  { place, channelId }: KnownMenu,
  { channels: { data: channels = [] }, menus = [] }: Menus,
  names: LinkTargets,
  /** Missing for the original. */
  language: Language | undefined
) {
  const { t } = useTranslation()
  const listOf = useWordList()
  const textsOf = useTextsOf()
  const text = (key: string, values: Record<string, unknown> = {}) =>
    t(`storefrontStudio.menus.editor.items.hidden.${key}`, values)
  /** Those that get this menu, once it is live. */
  const users = channels.filter(({ id }) =>
    channelId === null ? !menuAt(menus, place, id)?.isLive : id === channelId
  )
  /** With the name of the item, where another one below it is hidden with it. */
  return (
    item: EditedItem,
    name?: string
  ): { text: string; isForAll: boolean } | undefined => {
    const named = namedItem(item)
    const locale = language?.code
    const link = hiddenBy(named, names, { locale })
    const described = link === undefined ? undefined : names.find(link)
    if (described) {
      return {
        text:
          name !== undefined
            ? text("above", { name })
            : described.status === "available"
              ? text("off", { language: language?.name })
              : text(described.status, {
                  ...textsOf(described.kind),
                  context: kindKey(described.kind),
                }),
        isForAll: true,
      }
    }
    const missing = users.filter(
      ({ id }) => hiddenBy(named, names, { locale, channel: id }) !== undefined
    )
    if (missing.length === 0) {
      return undefined
    }
    const isForAll = missing.length === users.length
    if (name !== undefined && isForAll) {
      return { text: text("above", { name }), isForAll }
    }
    const values = {
      name,
      context: name === undefined ? undefined : "above",
    }
    return {
      text:
        missing.length > NAMED
          ? text("channels", { ...values, count: missing.length })
          : text("channel", {
              ...values,
              names: listOf(missing.map(({ name }) => name)),
            }),
      isForAll,
    }
  }
}

const RemoveQuestion = ({
  name,
  below,
  isForGood,
  ...props
}: {
  name: string
  /** How many items go with it. */
  below: number
  isForGood: boolean
  focusAfter: () => HTMLElement | null
  onCancel: () => void
  onConfirm: () => void
}) => {
  const { t } = useTranslation()
  const text = (key: string, values: Record<string, unknown> = {}) =>
    t(`storefrontStudio.menus.editor.items.remove.${key}`, values)
  return (
    <AskPrompt
      {...props}
      title={text("title", { name })}
      text={
        <>
          <p>
            {text("text", below > 0 ? { count: below, context: "below" } : {})}
          </p>
          {isForGood && <p>{text("forGood")}</p>}
        </>
      }
      cancel={t("storefrontStudio.dialog.cancel")}
      action={text("confirm")}
    />
  )
}

/** The question before the menu that is open is deleted, which nothing is saved into then. */
const DeleteMenu = ({
  known,
  menu,
  editor: { store, guard },
  onDeleted,
  onClose,
}: {
  known: Menus
  menu: KnownMenu
  editor: Pick<ReturnType<typeof useDraftEditor>, "store" | "guard">
  onDeleted: () => void
  onClose: () => void
}) => {
  const isDeleted = useRef(false)
  return (
    <DeleteMenuDialog
      known={known}
      menu={menu}
      change={async () => {
        store.giveUp()
        try {
          await deleteForGood(menu)
        } catch (error) {
          store.open()
          void store.save()
          throw error
        }
        isDeleted.current = true
      }}
      onClose={() => {
        if (isDeleted.current) {
          guard.drop()
          onDeleted()
        } else {
          onClose()
        }
      }}
      onCloseAutoFocus={(event) => {
        event.preventDefault()
        focusRowMenu(ACTIONS_ID)
      }}
    />
  )
}
