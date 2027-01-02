import { FocusModal, Input, Skeleton, Tabs } from "@medusajs/ui"
import { useEffect, useEffectEvent, useId, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import {
  useHref,
  useLocation,
  useNavigate,
  type Location,
} from "react-router-dom"
import type { FieldDescription } from "../../definitions"
import { isRecordKind, recordIn, recordKinds } from "../../definitions/records"
import { suggestSlug } from "../../definitions/slug"
import { touched } from "../lib/api/query-keys"
import { useRefresh } from "../lib/api/request"
import { addressesElsewhere } from "../lib/draft/address-problems"
import { itemsOf, keyNear } from "../lib/draft/blocks"
import {
  blockFieldPath,
  blockLocalesPath,
  keyOfBlockAt,
  localeOf,
  originalPath,
  ownFieldPath,
  translationOf,
  translationPath,
  wholeAt,
  type EditedContent,
} from "../lib/draft/draft-parts"
import {
  recordTexts,
  useEditedRecord,
  type EditedRecord,
} from "../lib/api/described-records"
import type { Undone } from "../lib/draft/draft-store"
import { isDragging } from "../lib/dragging"
import {
  EditedTypeContext,
  hasAddressInSettings,
  isForSearch,
  isStoreType,
  POST,
  POST_CATEGORY,
  type EditedType,
} from "../lib/draft/edited-type"
import {
  sendDraft,
  useOpenedEntry,
  useVersion,
  type LoadedEntry,
  type OpenedEntry,
} from "../lib/api/entries"
import { isHomepage } from "../lib/api/homepages"
import { ImageSavedContext } from "../lib/image-saved"
import { asOwner } from "../lib/draft/leftovers"
import { placesOf, shownPath, type Place } from "../lib/draft/places"
import { returnFocusTo } from "../lib/return-focus"
import {
  editorPath,
  listPath,
  medusaRecordPath,
  openedFromIn,
} from "../lib/sections"
import { useEditorLanguages } from "../lib/hooks/use-editor-languages"
import { isMissing } from "../lib/api/errors"
import { useExamples, useTextsOf, useTypeTexts } from "../lib/texts/type-texts"
import { useAddressOf } from "../lib/hooks/use-address-of"
import { asShown } from "../lib/texts/use-page-title"
import { LanguagesContext } from "../lib/texts/use-readable"
import { useShownStorefronts } from "../lib/api/use-storefronts"
import { AddressField, AddressSettings } from "./address-field"
import { BlockList, blockButton, blockMenuButton } from "./block-list"
import { ChannelsField } from "./channels-field"
import { DefinitionFields } from "./definition-fields"
import { PostsInCategory } from "./posts-in-category"
import { SameForAll } from "./same-for-all"
import { SameSettings } from "./same-settings"
import { DescribedRecordNotice } from "./described-record"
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
import { EditorHeader, EditorState } from "./editor-header"
import { EditorViews } from "./editor-views"
import { focusField, focusOn, focusUndone, FormField } from "./form-field"
import { History, type ChosenVersion } from "./history"
import { LanguageSwitch } from "./language-switch"
import { Leftovers } from "./kept-value"
import { itemButton, ListField } from "./list-field"
import { LivePageMessage, LiveRecordMessage } from "./live-message"
import { LoadFailure } from "./load-failure"
import { Preview } from "./preview"
import { PublishSummary } from "./publish-summary"
import { ScheduleCard } from "./schedule-card"
import { RestoredMessage, RestoreQuestion, useRestore } from "./restore"
import { focusRowMenu } from "./row-menu"
import { SettingsSection } from "./settings-section"
import { StorefrontSelect } from "./storefront-select"
import { TranslationField, TranslationFields } from "./translation-fields"
import { UndoButtons } from "./undo-buttons"
import { VersionBar } from "./version-bar"
import { toText } from "../lib/draft/to-text"

/** The tab that has no form. */
const HISTORY = "history"

/** The button that opens a new entry. A list has one, and never two. */
export const CREATE_BUTTON_ID = "sfs-create-page"

/** Above the list of the products, which has no button for a new one. */
export const PRODUCTS_HEADING_ID = "sfs-products-heading"

/** About how much of a title a search engine shows. */
const SEARCH_TITLE_LENGTH = 60

/** The key above what is said before there is anything to edit. */
const textsOf = (type: EditedType) => {
  const kind = recordKinds.find((kind) => kind === type)
  return kind ? `${recordTexts(kind)}.editor` : "storefrontStudio.editor"
}

/**
 * The full-screen editor of a page, of an entry of a type that the store adds, or of
 * what describes a record of Medusa, over the list that it was opened from. That list's
 * search and filters stay in the address. One that was opened from Medusa's page of the
 * record leads back there.
 */
export const EntryEditor = ({
  type,
  entryId,
  onCreated,
}: {
  type: EditedType
  /** Missing for a new entry. A description is created before it is opened. */
  entryId: string | undefined
  onCreated?: (entryId: string) => void
}) => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { search, state } = useLocation() as Location<unknown>
  const openedFrom = openedFromIn(state)
  const opened = useOpenedEntry(type, entryId)
  const refreshLists = useRefresh(touched.drafts)
  const [opener] = useState(() => document.activeElement)
  const texts = textsOf(type)
  const about = useTextsOf()(type)
  const described = opened.data?.entry && recordIn(opened.data.entry)
  /** Missing for anything else, which has a title, an address and channels of its own. */
  const record = useEditedRecord(described)

  const showList = () =>
    void navigate({ pathname: listPath(type), search }, { replace: true })
  /**
   * Medusa has no page any more of a record that is deleted. Without its entry, which
   * goes with it, nothing here says which record it was.
   */
  const isGone = record?.state === "gone" || isMissing(opened.error)
  // A product has a list of ours that it can be opened from too.
  const ownPage =
    described && described.kind !== "product"
      ? medusaRecordPath(described)
      : undefined
  const backTo = openedFrom ?? ownPage
  const close = () =>
    backTo === undefined || isGone
      ? showList()
      : void navigate(backTo, { replace: true })

  const pathBefore = openedFrom?.pathname ?? ownPage
  const addressBefore = useHref(pathBefore ?? "")
  /** The address before is known only once the entry is loaded. */
  const onLeft = useEffectEvent(() => {
    // The list is there again, but as it was before.
    void refreshLists()
    if (
      pathBefore !== undefined &&
      window.location.pathname === addressBefore
    ) {
      returnFocusTo(pathBefore)
    }
  })
  // However it is left, also by the browser's own button.
  useEffect(() => () => onLeft(), [])

  return (
    <FocusModal open onOpenChange={(isOpen) => !isOpen && close()}>
      <FocusModal.Content
        className="sfs-editor sfs-draft"
        aria-describedby={undefined}
        onCloseAutoFocus={(event) => {
          // Without a trigger of its own, the modal would drop the focus.
          event.preventDefault()
          if (
            entryId !== undefined &&
            opener instanceof HTMLElement &&
            opener !== document.body &&
            opener.isConnected
          ) {
            opener.focus()
          } else if (!isRecordKind(type)) {
            document.getElementById(CREATE_BUTTON_ID)?.focus()
          } else if (!described || !focusRowMenu(described.id)) {
            document.getElementById(PRODUCTS_HEADING_ID)?.focus()
          }
        }}
        onEscapeKeyDown={(event) => {
          // It puts back what is dragged, and does not close the editor as well, not
          // even when it is held down.
          if (isDragging() || event.repeat) {
            event.preventDefault()
          }
        }}
        onInteractOutside={(event) => {
          // A message lies over the editor, and is not a way out of it.
          if (
            event.target instanceof Element &&
            event.target.closest("[data-sonner-toaster]")
          ) {
            event.preventDefault()
          }
        }}
      >
        {opened.data ? (
          <EditedTypeContext value={type}>
            <Editor
              type={type}
              opened={opened.data}
              record={record}
              onCreated={onCreated}
            />
          </EditedTypeContext>
        ) : (
          <>
            <EditorHeader>
              <FocusModal.Title asChild>
                <h1 className="sr-only">{t(`${texts}.title`, about)}</h1>
              </FocusModal.Title>
            </EditorHeader>
            {opened.isError ? (
              <LoadFailure
                texts={texts}
                about={about}
                error={opened.error}
                isFetching={opened.isFetching}
                onRetry={() => void opened.refetch()}
                onClose={showList}
              />
            ) : (
              <Loading text={t(`${texts}.loading`, about)} />
            )}
          </>
        )}
      </FocusModal.Content>
    </FocusModal>
  )
}

const Editor = ({
  type,
  opened,
  record,
  onCreated,
}: {
  type: EditedType
  opened: OpenedEntry
  /** Missing for a page. */
  record: EditedRecord | undefined
  onCreated: ((entryId: string) => void) | undefined
}) => {
  const { t } = useTranslation()
  const about = useTypeTexts()
  const examples = useExamples()
  const addressOf = useAddressOf(type)
  /** A page, or an entry of the store's: with a title, an address and Settings. */
  const isPage = record === undefined
  const { definition, blockTypes, entry: openedEntry, wasPublished } = opened
  const known = useEditorLanguages()
  const { languages, nameOf: languageName, context: languagesContext } = known
  const { locales: codes } = languagesContext
  /** What the preview shows in place of the draft, while the history is open. */
  const [chosen, setChosen] = useState<ChosenVersion>()
  /** On a phone, the form and the preview take turns. Elsewhere both are there. */
  const [view, setView] = useState("edit")

  const editor = useDraftEditor({
    opened,
    send: sendDraft(type),
    codes,
    addressOf: ({ id }) => editorPath({ type, id }),
    isViewing: chosen !== undefined,
    // A description has no Settings.
    isSwitchedInSummary: !isPage && codes.length > 0,
    onRefused: () => setView("edit"),
    onUndone: (undone) => {
      setFollowsTitle(hasSuggestedSlug(undone.after))
      goToUndone(undone)
    },
  })
  const { store, state, problemByPath, errors, isInert, guard, setTarget } =
    editor
  const { entry, content, stored, refused, failure, progress, isRestoring } =
    state
  const { isReadOnly } = editor
  const { title, summaryTitle, doneText } = useTitles(content.title, record)
  const edited = useEditedLanguage(editor, known)
  const { language, setLocale, translating } = edited

  /** Its record can be gone too. */
  const readRecordAgain = useEffectEvent(() => record?.refetch())
  useEffect(() => {
    if (failure?.reason === "deleted") {
      readRecordAgain()
    }
  }, [failure])
  const createdId = openedEntry ? undefined : entry?.id
  const tellCreated = useEffectEvent((id: string) => onCreated?.(id))
  useEffect(() => {
    // Not on the way out, which this would call off.
    if (createdId !== undefined && !guard.isLeaving) {
      tellCreated(createdId)
    }
  }, [createdId, guard.isLeaving])

  const titleInput = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!openedEntry) {
      titleInput.current?.focus()
    }
  }, [openedEntry])

  // Here, because the list is gone while another tab is shown. Also those of the
  // items in the blocks.
  const [openBlocks, setOpenBlocks] = useState<ReadonlySet<string>>(new Set())
  const openBlock = (key: string, isOpen: boolean) =>
    setOpenBlocks((current) => {
      const next = new Set(current)
      if (isOpen) {
        next.add(key)
      } else {
        next.delete(key)
      }
      return next
    })

  const isForbidden = Boolean(editor.forbidden)
  const [wasForbidden, setWasForbidden] = useState(false)
  if (isForbidden !== wasForbidden) {
    setWasForbidden(isForbidden)
    if (isForbidden) {
      // The buttons that open them are off, and all of it is there to be read.
      setOpenBlocks(new Set(allKeys(content)))
    }
  }

  const [everPublished, setEverPublished] = useState(wasPublished)
  const isLive = entry?.live != null
  const isHome = entry?.placements.some(isHomepage) ?? false
  /** Live now, or ever. The address is in Settings then, and before in Content. */
  const isPublished = everPublished || isLive
  const isAddressInSettings = isPublished || hasAddressInSettings(type)
  // It stays so when someone takes the page offline.
  if (isLive && !everPublished) {
    setEverPublished(true)
  }

  const version = useVersion(entry?.id, chosen?.number)
  const storefronts = useShownStorefronts(
    record
      ? // Those that it has now, also for a version from before.
        channelsOf(record)
      : // A new entry is in all channels until it is stored.
        ((chosen && version.data ? version.data : entry?.draft)
          ?.sales_channel_ids ?? null)
  )
  /** How often an alt text was saved here, which the preview shows too. */
  const [imageSaves, setImageSaves] = useState(0)
  const [countImageSave] = useState(
    () => () => setImageSaves((count) => count + 1)
  )
  const [tab, setTab] = useState("content")
  const openTab = (tab: string) => {
    setTab(tab)
    if (tab !== HISTORY) {
      setChosen(undefined)
    }
  }
  const goTo = (place: Place) => {
    const { path, field, block, item, locale } = place
    if (locale !== undefined && !codes.includes(locale)) {
      // It is above the form of the original, whichever of its tabs is open.
      setLocale(undefined)
      if (tab === HISTORY) {
        openTab("content")
      }
      setTarget({ focus: () => focusField(path) })
      return
    }
    const isInContent =
      !isPage ||
      block !== undefined ||
      // What is left over is there, whatever its field is for.
      place.shownAt !== undefined ||
      (field !== undefined &&
        (item !== undefined || !isForSearch(field.name))) ||
      originalPath(path) === "title" ||
      (path === "slug" && !isAddressInSettings)
    setLocale(locale)
    openTab(isInContent ? "content" : "settings")
    if (block) {
      openBlock(block.key, true)
    }
    if (item) {
      openBlock(item.key, true)
    }
    setTarget({ focus: () => focusField(shownPath(place)) })
  }

  const [followsTitle, setFollowsTitle] = useState(() =>
    hasSuggestedSlug(content)
  )
  const loadNewer = (newer: LoadedEntry) => {
    store.replace(newer.entry)
    setEverPublished(newer.wasPublished)
    setFollowsTitle(hasSuggestedSlug(newer.entry.draft))
    // It is there to be looked at.
    setChosen(undefined)
  }

  /** Blocks from when the type had them stop every save until they are taken out. */
  const hasBlocks = definition.has_blocks !== false || content.blocks.length > 0
  const contentTab = useRef<HTMLButtonElement>(null)
  const restore = useRestore(editor, {
    onRestored: () => {
      openTab("content")
      setView("edit")
      setEverPublished(true)
      setFollowsTitle(hasSuggestedSlug(content))
      // The button that was used is gone.
      setTarget({ focus: () => contentTab.current?.focus() })
    },
  })
  const changeTitle = (title: string) =>
    store.change(
      {
        title,
        ...(followsTitle &&
          !isPublished && { slug: suggestSlug(title) }),
      },
      true
    )

  const goToUndone = ({ path, before, after }: Undone) => {
    // On a phone with a keyboard, it can be the preview's turn.
    setView("edit")
    const whole = wholeAt(path)
    const block = keyOfBlockAt(path)
    if (whole || (block !== undefined && path === blockLocalesPath(block))) {
      // Only the original has the buttons for these.
      setLocale(undefined)
      openTab("content")
    }
    if (whole?.item) {
      const { block } = whole
      const { list, key } = whole.item
      const listPath =
        block === undefined ? ownFieldPath(list) : blockFieldPath(block, list)
      const itemsIn = (content: EditedContent) =>
        itemsOf(
          block === undefined
            ? content
            : content.blocks.find(({ key }) => key === block),
          list
        )
      if (block !== undefined) {
        openBlock(block, true)
      }
      const next = keyNear(key, itemsIn(before), itemsIn(after))
      setTarget({
        focus: () =>
          next === undefined ? focusField(listPath) : focusOn(itemButton(next)),
      })
    } else if (whole?.block !== undefined) {
      const next = keyNear(whole.block, before.blocks, after.blocks)
      setTarget({ focus: () => focusOn(blockButton(next)) })
    } else if (block !== undefined && path === blockLocalesPath(block)) {
      setTarget({ focus: () => focusOn(blockMenuButton(block)) })
    } else {
      const original = originalPath(path)
      const place = placesOf(after, definition, blockTypes).find(
        ({ path }) => path === original
      )
      goTo({ ...place, path, locale: localeOf(path) })
      setTarget({
        focus: () =>
          // The switch of a description's language is only in the summary.
          focusUndone(
            path,
            block === undefined ? undefined : blockButton(block)
          ),
      })
    }
  }
  const reasonNotToStep =
    progress === "scheduling"
      ? t("storefrontStudio.editor.undo.scheduling")
      : progress === "publishing"
        ? t("storefrontStudio.editor.undo.publishing", about)
        : isRestoring
          ? t("storefrontStudio.editor.publish.reasons.restoring")
          : chosen && t("storefrontStudio.editor.undo.viewing")

  /** Of the title for search engines, as the form shows it. */
  const searchTitle = translating
    ? translationOf(
        content,
        translationPath(ownFieldPath("seo_title"), translating.language.code)
      )?.value
    : content.fields.seo_title
  /** A post has more above its blocks than a page, and so less room for each text. */
  const rows = isStoreType(type) ? 2 : undefined
  // It keeps the date of the publish before, which the hint says.
  const contentPlaceholders =
    type === POST && isPublished
      ? { date: t("storefrontStudio.editor.chooseDate") }
      : undefined
  const searchPlaceholders = { seo_title: asShown(content.title) }
  const searchHints = {
    seo_title: t("storefrontStudio.editor.search.length", {
      used: [...toText(searchTitle)].length,
      about: SEARCH_TITLE_LENGTH,
    }),
    seo_image: t("storefrontStudio.editor.search.image"),
  }
  const contentHints = useContentHints(type, {
    isPublished,
    hasDate: Boolean(content.fields.date),
  })
  const addressHint =
    type === "page"
      ? t("storefrontStudio.editor.address.nested")
      : content.slug === ""
        ? undefined
        : t("storefrontStudio.editor.publish.summary.goesLiveAt", {
            address: addressOf(content.slug),
          })
  const searchTitleId = useId()
  /** One that the store adds, whose title visitors may see elsewhere than they expect. */
  const isOwnType = isStoreType(type) && type !== POST && type !== POST_CATEGORY
  const titleHint =
    isOwnType || (!isPublished && type !== POST)
      ? t("storefrontStudio.editor.titleHint")
      : undefined
  const hasLineBelowTitle = isOwnType || !isAddressInSettings
  const listOf = (field: FieldDescription) => (
    <ListField
      group="content_types"
      ownerType={definition}
      field={field}
      owner={{ fields: content.fields }}
      path={ownFieldPath(field.name)}
      refused={refused}
      problems={problemByPath}
      translating={translating}
      openKeys={openBlocks}
      onOpenChange={openBlock}
      store={store}
    />
  )
  const elsewhere = isPage
    ? addressesElsewhere({
        content,
        errors,
        listed: editor.problems,
        codes,
        language: language?.code,
        isFieldShown:
          tab === (language || isAddressInSettings ? "settings" : "content"),
      })
    : []
  const searchFields = isPage
    ? definition.fields.filter(({ name }) => isForSearch(name))
    : []
  /** What visitors see: none of a page, which has only blocks. */
  const contentFields = definition.fields.filter(
    (field) => !searchFields.includes(field)
  )
  /** The form of some fields of the type. */
  const ownFields = (
    fields: FieldDescription[],
    hints?: Record<string, string>,
    placeholders?: Record<string, string>
  ) =>
    translating ? (
      <TranslationFields
        // Each language has its own, and what is done there stays there.
        key={`own-${translating.language.code}`}
        group="content_types"
        definition={{ ...definition, fields }}
        pathOf={ownFieldPath}
        translating={translating}
        hints={hints}
        rows={rows}
        listOf={listOf}
      />
    ) : (
      <DefinitionFields
        group="content_types"
        definition={{ ...definition, fields }}
        values={content.fields}
        pathOf={ownFieldPath}
        errors={errors}
        hints={hints}
        rows={rows}
        placeholders={placeholders}
        listOf={listOf}
        onChange={(name, value, isTyped) =>
          store.change({ [ownFieldPath(name)]: value }, isTyped)
        }
      />
    )

  return (
    <ImageSavedContext value={countImageSave}>
      <LanguagesContext value={languagesContext}>
        <EditorHeader>
          <EditorState
            title={title}
            state={state}
            reason={editor.reason}
            doneText={doneText}
            selectors={
              <>
                <StorefrontSelect
                  className="sfs-editor-storefront"
                  storefronts={storefronts.shown}
                  current={storefronts.current}
                  onChoose={storefronts.choose}
                />
                <LanguageChoice editor={editor} known={known} edited={edited} />
              </>
            }
            isPreparing={editor.isPreparing}
            onPublish={editor.openSummary}
          />
        </EditorHeader>
        <EditorViews
          view={view}
          onView={setView}
          preview={
            <>
              {chosen && <VersionBar version={chosen} restore={restore} />}
              <Preview
                type={type}
                title={title}
                entry={entry}
                record={record}
                version={chosen && version}
                locale={language?.code}
                storefronts={storefronts}
                imageSaves={imageSaves}
                history={
                  <UndoButtons
                    canUndo={state.canUndo}
                    canRedo={state.canRedo}
                    reason={reasonNotToStep}
                    onStep={editor.step}
                  />
                }
              />
            </>
          }
        >
          <Tabs value={tab} onValueChange={openTab} className="sfs-editor-tabs">
            <div className="sfs-editor-tab-bar border-b">
              <Tabs.List>
                <Tabs.Trigger ref={contentTab} value="content">
                  {t("storefrontStudio.editor.tabs.content")}
                </Tabs.Trigger>
                {isPage && (
                  <Tabs.Trigger value="settings">
                    {t("storefrontStudio.editor.tabs.settings")}
                  </Tabs.Trigger>
                )}
                <Tabs.Trigger value={HISTORY}>
                  {t("storefrontStudio.editor.tabs.history")}
                </Tabs.Trigger>
              </Tabs.List>
            </div>
            <div
              className="sfs-editor-body"
              onFocusCapture={edited.onFocusCapture}
            >
              <EditorNotices
                editor={editor}
                elsewhere={tab === HISTORY ? [] : elsewhere}
                languageName={languageName}
                onGoTo={goTo}
                onRestoreAgain={restore.restoreAgain}
              />
              {/* What is about the draft and stops nothing is only above its form. */}
              {tab !== HISTORY && (
                <>
                  <ScheduleCard editor={editor} />
                  <LanguageNotices
                    editor={editor}
                    known={known}
                    edited={edited}
                    isHomepage={isHome}
                    onGoTo={goTo}
                  />
                </>
              )}
              <Tabs.Content
                value="content"
                className="sfs-editor-form"
                inert={isInert}
              >
                <DraftFields isReadOnly={isReadOnly}>
                  {record ? (
                    <>
                      <DescribedRecordNotice record={record} />
                      {ownFields(
                        contentFields,
                        contentHints,
                        contentPlaceholders
                      )}
                    </>
                  ) : translating ? (
                    <TranslationField
                      // Each language has its own, and what is done there stays there.
                      key={`title-${translating.language.code}`}
                      label={t("storefrontStudio.editor.titleField")}
                      kind="text"
                      originalPath="title"
                      translating={translating}
                    />
                  ) : (
                    <>
                      <FormField
                        label={t("storefrontStudio.editor.titleField")}
                        path="title"
                        error={errors.title}
                        hint={titleHint}
                      >
                        {(control) => (
                          <Input
                            {...control}
                            ref={titleInput}
                            className="sfs-input"
                            autoComplete="off"
                            placeholder={examples.title}
                            value={content.title}
                            onChange={(event) => changeTitle(event.target.value)}
                          />
                        )}
                      </FormField>
                      {!isAddressInSettings && (
                        <AddressField
                          label={t("storefrontStudio.editor.address.title")}
                          slug={content.slug}
                          placeholder={examples.address}
                          error={errors.slug}
                          onChange={(slug) => {
                            setFollowsTitle(false)
                            store.change({ slug }, true)
                          }}
                          hint={
                            type !== "page" && addressHint !== undefined
                              ? addressHint
                              : followsTitle
                                ? t("storefrontStudio.editor.address.hint")
                                : undefined
                          }
                        />
                      )}
                      {hasLineBelowTitle && (
                        <div className="sfs-editor-line-between border-b" />
                      )}
                    </>
                  )}
                  {isPage &&
                    ownFields(contentFields, contentHints, contentPlaceholders)}
                  {isPage && translating && (
                    <SameForAll definition={definition} fields={contentFields} />
                  )}
                  {type === POST_CATEGORY && !translating && entry && (
                    <PostsInCategory id={entry.id} />
                  )}
                  {isStoreType(type) && !translating && (
                    <Leftovers
                      group="content_types"
                      owner={asOwner(content)}
                      definition={definition}
                      pathOf={ownFieldPath}
                      errors={problemByPath}
                      onChange={(parts) => store.change(parts)}
                    />
                  )}
                  {hasBlocks && (
                    <BlockList
                      key={`blocks-${language?.code}`}
                      blockTypes={blockTypes}
                      blocks={content.blocks}
                      stored={stored.blocks}
                      refused={refused}
                      problems={problemByPath}
                      hasTitle={
                        !isPage || !isPublished || contentFields.length > 0
                      }
                      translating={translating}
                      openKeys={openBlocks}
                      onOpenChange={openBlock}
                      canAdd={definition.has_blocks !== false}
                      onEmptied={() =>
                        setTarget({ focus: () => contentTab.current?.focus() })
                      }
                      store={store}
                    />
                  )}
                </DraftFields>
              </Tabs.Content>
              {isPage && (
                <Tabs.Content
                  value="settings"
                  className="sfs-editor-form"
                  inert={isInert}
                >
                  <DraftFields isReadOnly={isReadOnly}>
                    {language && (
                      <LanguageSwitch
                        key={`switch-${language.code}`}
                        language={language}
                        isOn={
                          content.translations[language.code]?.is_enabled ?? true
                        }
                        isHomepage={isHome}
                        onChange={(isOn) =>
                          store.change({
                            [translationPath("is_enabled", language.code)]: isOn,
                          })
                        }
                      />
                    )}
                    <AddressSettings
                      content={content}
                      language={language}
                      languages={languages}
                      oldAddresses={entry ? entry.old_addresses : []}
                      isLive={isLive}
                      hasOriginal={isAddressInSettings}
                      hint={addressHint}
                      errors={errors}
                      onChange={(path, slug) => {
                        if (path === "slug") {
                          setFollowsTitle(false)
                        }
                        store.change({ [path]: slug }, true)
                      }}
                    />
                    {!language && (
                      <ChannelsField
                        ids={content.sales_channel_ids}
                        error={errors.sales_channel_ids}
                        onChange={(sales_channel_ids) =>
                          store.change({ sales_channel_ids })
                        }
                      />
                    )}
                    {searchFields.length > 0 && (
                      <SettingsSection
                        key={`search-${language?.code}`}
                        id={searchTitleId}
                        title={t("storefrontStudio.editor.search.title")}
                      >
                        {ownFields(searchFields, searchHints, searchPlaceholders)}
                      </SettingsSection>
                    )}
                    {language && (
                      <SameSettings
                        content={content}
                        definition={definition}
                        searchFields={searchFields}
                        onGoTo={goTo}
                      />
                    )}
                  </DraftFields>
                </Tabs.Content>
              )}
              <Tabs.Content
                value={HISTORY}
                className="sfs-editor-form"
                inert={isRestoring}
              >
                <History entry={entry} chosen={chosen} onChoose={setChosen} />
              </Tabs.Content>
            </div>
          </Tabs>
        </EditorViews>
        <div aria-live="polite" className="sr-only">
          <LastStep editor={editor} languageName={languageName} />
          <RestoredMessage editor={editor} restore={restore} />
          {/* Their fields are not in sight, and the list is not read by itself. */}
          {elsewhere.length > 0 && (
            <p>
              {t("storefrontStudio.editor.address.elsewhere", {
                count: elsewhere.length,
              })}
            </p>
          )}
        </div>
        {entry &&
          progress === "live" &&
          (record ? (
            <LiveRecordMessage
              title={doneText}
              record={record}
              storefront={storefronts.current}
            />
          ) : (
            <LivePageMessage
              title={doneText}
              entry={entry}
              storefront={storefronts.current}
            />
          ))}
        <EditorDialogs
          editor={editor}
          languageName={languageName}
          onLoad={loadNewer}
        >
          {entry && editor.isReviewing && (
            <PublishSummary
              title={summaryTitle}
              record={record}
              entry={entry}
              content={content}
              definition={definition}
              blockTypes={blockTypes}
              languages={languages}
              status={edited.statuses}
              languageName={languageName}
              isHomepage={isHome}
              wasPublished={isPublished}
              times={editor.times}
              canEnd={editor.canEnd}
              onPublish={editor.publish}
              onClose={() => editor.setReviewing(false)}
            />
          )}
          <RestoreQuestion restore={restore} />
        </EditorDialogs>
      </LanguagesContext>
    </ImageSavedContext>
  )
}

/** Of all blocks, and of the items in the lists of the entry and its blocks. */
const allKeys = ({ fields, blocks }: EditedContent): string[] =>
  [
    ...blocks,
    ...[{ fields }, ...blocks].flatMap((owner) =>
      Object.keys(owner.fields).flatMap((list) => itemsOf(owner, list))
    ),
  ].map(({ key }) => key)

/** What the fields are for of which we know it. */
function useContentHints(
  type: EditedType,
  { isPublished, hasDate }: { isPublished: boolean; hasDate: boolean }
): Record<string, string> | undefined {
  const { t } = useTranslation()
  if (type === POST) {
    return {
      excerpt: t("storefrontStudio.editor.post.excerpt"),
      ...(isPublished &&
        !hasDate && { date: t("storefrontStudio.editor.post.sameDate") }),
    }
  }
  if (type === POST_CATEGORY) {
    return {
      description: t("storefrontStudio.editor.postCategory.description"),
    }
  }
  if (type === "category") {
    return { description: t("storefrontStudio.editor.record.description") }
  }
  return undefined
}

/** What is edited, by its name, and that name in the texts about its publish. */
function useTitles(pageTitle: string, edited: EditedRecord | undefined) {
  const { t } = useTranslation()
  const about = useTypeTexts()
  if (!edited) {
    const title =
      asShown(pageTitle) || t("storefrontStudio.editor.untitled", about)
    return {
      title,
      summaryTitle: t("storefrontStudio.editor.publish.summary.title", {
        title,
      }),
      doneText: t("storefrontStudio.editor.publish.done", { title }),
    }
  }
  const { kind, name, record } = edited
  const texts = `${recordTexts(kind)}.editor`
  const isSeen = record !== undefined && !record.hidden
  const text = (key: string) =>
    name === undefined
      ? t(`${texts}.${key}NoName`)
      : t(`${texts}.${key}`, { title: name })
  return {
    title:
      name ??
      // It is there in a moment.
      (edited.state === "loading" ? "…" : t(`${texts}.title`)),
    summaryTitle: text("publish"),
    // Visitors cannot see it as long as they cannot see its record.
    doneText: text(isSeen ? "live" : "published"),
  }
}

/** The channels that it is shown in, `null` for all. `undefined` while not known. */
function channelsOf({
  kind,
  state,
  record,
}: EditedRecord): string[] | null | undefined {
  if (kind !== "product") {
    // Medusa gives these none, so there is nothing to wait for.
    return state === "gone" ? undefined : null
  }
  return Array.isArray(record?.channels) ? record.channels : undefined
}

/**
 * The draft does not say whether its address was changed by hand, so one that
 * still is what the title gives counts as not changed.
 */
const hasSuggestedSlug = ({ title, slug }: { title: string; slug: string }) =>
  slug === suggestSlug(title)

const Loading = ({ text }: { text: string }) => (
  <div className="sfs-editor-main">
    <div role="status" className="sfs-editor-panel">
      <div className="sfs-editor-tab-bar border-b" />
      <span className="sr-only">{text}</span>
      <div className="sfs-editor-body sfs-editor-form">
        <Skeleton style={{ height: 56 }} />
        <Skeleton style={{ height: 52 }} />
      </div>
    </div>
    <div className="sfs-preview">
      <div className="sfs-preview-bar bg-ui-bg-base border-b" />
    </div>
  </div>
)
