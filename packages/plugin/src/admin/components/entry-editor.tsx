import { FocusModal, Input, Skeleton, Tabs } from "@medusajs/ui"
import { useEffect, useId, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { useHref, useLocation, useNavigate } from "react-router-dom"
import { suggestSlug } from "../../definitions/slug"
import { countTexts } from "../../definitions/translation-counts"
import { itemsOf, keyNear } from "../lib/blocks"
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
} from "../lib/draft-parts"
import type { Undone } from "../lib/draft-store"
import { isDragging } from "../lib/dragging"
import { EditedTypeContext, type EditedType } from "../lib/edited-type"
import {
  sendDraft,
  useOpenedEntry,
  useRefreshLists,
  useVersion,
  type Entry,
  type LoadedEntry,
  type OpenedEntry,
} from "../lib/entries"
import { isHomepage } from "../lib/homepages"
import { ImageSavedContext } from "../lib/image-saved"
import { nextMissing, placesOf, shownPath, type Place } from "../lib/places"
import { useEditedProduct, type EditedProduct } from "../lib/product-descriptions"
import { returnFocusTo } from "../lib/return-focus"
import { editorPath, listPath, openedFromIn } from "../lib/sections"
import { useVersionDate } from "../lib/use-edited-at"
import { useEditorLanguages } from "../lib/use-editor-languages"
import { isMissing } from "../lib/use-error-text"
import { asShown } from "../lib/use-page-title"
import { LanguagesContext } from "../lib/use-readable"
import { useShownStorefronts } from "../lib/use-storefronts"
import { AddressField, AddressSettings } from "./address-field"
import { BlockList, blockButton, blockMenuButton } from "./block-list"
import { ChannelsField } from "./channels-field"
import { DefinitionFields } from "./definition-fields"
import { DescribedProductNotice } from "./described-product"
import {
  EditorDialogs,
  EditorNotices,
  LastStep,
  useDraftEditor,
} from "./draft-editor"
import { EditorHeader, EditorState } from "./editor-header"
import { EditorViews } from "./editor-views"
import { EditsNotice, OtherEdits, UnknownEdits } from "./edits-notice"
import { focusField, FormField } from "./form-field"
import { History, type ChosenVersion } from "./history"
import { LanguageSelect, LoadLanguages } from "./language-select"
import { LanguageSwitches } from "./language-switches"
import { itemButton } from "./list-field"
import { LiveDescriptionMessage, LivePageMessage } from "./live-message"
import { LoadFailure } from "./load-failure"
import { Preview } from "./preview"
import { PublishSummary } from "./publish-summary"
import { focusRowMenu } from "./row-menu"
import { SettingsSection } from "./settings-section"
import { StorefrontSelect } from "./storefront-select"
import {
  TranslationField,
  TranslationFields,
  type Translating,
} from "./translation-fields"
import { TranslationSummary } from "./translation-summary"
import { UndoButtons } from "./undo-buttons"
import { RestorePrompt, VersionBar } from "./version-bar"

/** The tab that has no form. */
const HISTORY = "history"

/** The button that opens a new page. The list has one, and never two. */
export const CREATE_BUTTON_ID = "sfs-create-page"

/** Above the list of the products, which has no button for a new one. */
export const PRODUCTS_HEADING_ID = "sfs-products-heading"

/** About how much of a title a search engine shows. */
const SEARCH_TITLE_LENGTH = 60

/** The key above what is said before there is anything to edit. */
const textsOf = (type: EditedType) =>
  type === "product"
    ? "storefrontStudio.products.editor"
    : "storefrontStudio.editor"

/**
 * The full-screen editor of a page or of a product's description, over the list that
 * it was opened from. That list's search and filters stay in the address. One that was
 * opened from Medusa's page of the product leads back there.
 */
export const EntryEditor = ({
  type,
  entryId,
  onCreated,
}: {
  type: EditedType
  /** Missing for a new page. A description is created before it is opened. */
  entryId: string | undefined
  onCreated?: (entryId: string) => void
}) => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { search, state } = useLocation()
  const openedFrom = openedFromIn(state)
  const opened = useOpenedEntry(type, entryId)
  const refreshLists = useRefreshLists()
  const [opener] = useState(() => document.activeElement)
  const texts = textsOf(type)
  const productId = opened.data?.entry?.product_id
  /** Missing for a page. It has a title, an address and channels of its own. */
  const product = useEditedProduct(productId)

  const showList = () =>
    navigate({ pathname: listPath(type), search }, { replace: true })
  /**
   * Medusa has no page any more of a product that is deleted. Without its description,
   * which goes with it, nothing here says which product it was.
   */
  const isGone = product?.state === "gone" || isMissing(opened.error)
  const close = () =>
    openedFrom && !isGone
      ? navigate(openedFrom, { replace: true })
      : showList()

  const addressBefore = useHref(openedFrom?.pathname ?? "")
  // However it is left, also by the browser's own button.
  useEffect(
    () => () => {
      // The list is there again, but as it was before.
      void refreshLists()
      if (openedFrom && window.location.pathname === addressBefore) {
        returnFocusTo(openedFrom.pathname)
      }
    },
    []
  )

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
          } else if (type === "page") {
            document.getElementById(CREATE_BUTTON_ID)?.focus()
          } else if (productId == null || !focusRowMenu(productId)) {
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
              product={product}
              onCreated={onCreated}
            />
          </EditedTypeContext>
        ) : (
          <>
            <EditorHeader>
              <FocusModal.Title asChild>
                <h1 className="sr-only">{t(`${texts}.title`)}</h1>
              </FocusModal.Title>
            </EditorHeader>
            {opened.isError ? (
              <LoadFailure
                texts={texts}
                error={opened.error}
                isFetching={opened.isFetching}
                onRetry={() => opened.refetch()}
                onClose={showList}
              />
            ) : (
              <Loading text={t(`${texts}.loading`)} />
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
  product,
  onCreated,
}: {
  type: EditedType
  opened: OpenedEntry
  /** Missing for a page. */
  product: EditedProduct | undefined
  onCreated: ((entryId: string) => void) | undefined
}) => {
  const { t } = useTranslation()
  const isPage = product === undefined
  const { definition, blockTypes, entry: openedEntry, wasPublished } = opened
  const {
    query: languagesQuery,
    languages,
    nameOf: languageName,
    context: languagesContext,
  } = useEditorLanguages()
  const { locales: codes } = languagesContext
  const [chosenLocale, setLocale] = useState<string>()
  /** The one that is translated into. It is the original's turn without one. */
  const language = languages?.languages.find(
    // Medusa's settings can remove it at any time.
    ({ code }) => code === chosenLocale
  )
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
    onRefused: () => setView("edit"),
    onUndone: (undone) => {
      followsTitle.current = hasSuggestedSlug(undone.after)
      goToUndone(undone)
    },
  })
  const {
    store,
    state,
    edits,
    unsettled,
    settle,
    problemByPath,
    errors,
    isInert,
    showRefusal,
    review,
    guard,
    setTarget,
  } = editor
  const { entry, content, stored, refused, failure, progress, isRestoring } =
    state
  const { title, summaryTitle, doneText } = useTitles(content.title, product)
  const isPublishing = progress === "publishing"

  const statuses = countTexts(content, codes, {
    type: definition,
    blockTypes,
  }).map((counts) => ({
    ...counts,
    is_enabled: content.translations[counts.locale]?.is_enabled ?? true,
  }))
  const status = statuses.find(({ locale }) => locale === language?.code)

  const shownEdits = language
    ? unsettled.filter(({ locale }) => locale === language.code)
    : unsettled

  useEffect(() => {
    if (failure?.reason === "deleted") {
      // Its product can be gone too.
      product?.refetch()
    }
  }, [failure])
  const createdId = openedEntry ? undefined : entry?.id
  useEffect(() => {
    // Not on the way out, which this would call off.
    if (createdId !== undefined && !guard.isLeaving) {
      onCreated?.(createdId)
    }
  }, [createdId, guard.isLeaving])

  const titleInput = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!openedEntry) {
      titleInput.current?.focus()
    }
  }, [])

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

  const [everPublished, setEverPublished] = useState(wasPublished)
  const isLive = entry?.live != null
  const isHome = entry?.placements.some(isHomepage) ?? false
  /** Live now, or ever. The address is in Settings then, and before in Content. */
  const isPublished = everPublished || isLive
  useEffect(() => {
    // It stays so when someone takes the page offline.
    if (isLive) {
      setEverPublished(true)
    }
  }, [isLive])

  const version = useVersion(entry?.id, chosen?.number)
  const storefronts = useShownStorefronts(
    product
      ? // Those that it has now, also for a version from before. `null` is unknown.
        (product.product?.sales_channel_ids ?? undefined)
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
  /**
   * Whether the summary is the only place that switches a language, because there
   * are no Settings. It then opens for what is live as it is too.
   */
  const isSwitchedInSummary = !isPage && codes.length > 0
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
      originalPath(path) === "title" ||
      (path === "slug" && !isPublished)
    // The addresses and the channels in Settings are there in every language.
    if (isInContent || field) {
      setLocale(locale)
    }
    openTab(isInContent ? "content" : "settings")
    if (block) {
      openBlock(block.key, true)
    }
    if (item) {
      openBlock(item.key, true)
    }
    setTarget({ focus: () => focusField(shownPath(place)) })
  }
  /** Where the next missing text is looked for from. */
  const lastPath = useRef<string>(undefined)
  const goToMissing = (locale: string) => {
    const place = nextMissing(
      content,
      definition,
      blockTypes,
      locale,
      lastPath.current
    )
    if (place) {
      goTo(place)
    }
  }
  const goToEdit = () => {
    const last = shownEdits.findIndex(
      ({ place }) => place.path === lastPath.current
    )
    goTo((shownEdits[last + 1] ?? shownEdits[0]).place)
  }

  const followsTitle = useRef(hasSuggestedSlug(content))
  const loadNewer = (newer: LoadedEntry) => {
    store.replace(newer.entry)
    setEverPublished(newer.wasPublished)
    followsTitle.current = hasSuggestedSlug(newer.entry.draft)
    // It is there to be looked at.
    setChosen(undefined)
  }

  const versionDate = useVersionDate()
  const dayOf = ({ published_at }: ChosenVersion) =>
    versionDate.dayInLine(new Date(published_at))
  /** The version that was last asked for, also when another one is shown since. */
  const [restoring, setRestoring] = useState<ChosenVersion>()
  const [isSaving, setSaving] = useState(false)
  const [isAskingToRestore, setAskingToRestore] = useState(false)
  const restore = async (version: ChosenVersion) => {
    setRestoring(version)
    setSaving(true)
    const isReady = await store.settle()
    setSaving(false)
    const { entry } = store.getState()
    if (!isReady || !entry) {
      showRefusal()
    } else if (hasUnpublished(entry, version)) {
      setAskingToRestore(true)
    } else {
      void store.restore(version.number)
    }
  }
  const contentTab = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (state.restored) {
      openTab("content")
      setView("edit")
      setEverPublished(true)
      editor.forgetStep()
      followsTitle.current = hasSuggestedSlug(content)
      // The button that was used is gone.
      setTarget({ focus: () => contentTab.current?.focus() })
    }
  }, [state.restored])
  const changeTitle = (title: string) =>
    store.change(
      {
        title,
        ...(followsTitle.current &&
          !isPublished && { slug: suggestSlug(title) }),
      },
      true
    )

  const goToUndone = ({ path, before, after }: Undone) => {
    // On a phone with a keyboard, it can be the preview's turn.
    setView("edit")
    const focus = (element: HTMLElement | null | undefined) => {
      element?.focus()
      element?.scrollIntoView({ block: "nearest" })
    }
    const whole = wholeAt(path)
    const block = keyOfBlockAt(path)
    if (whole || (block !== undefined && path === blockLocalesPath(block))) {
      // Only the original has the buttons for these.
      setLocale(undefined)
      openTab("content")
    }
    // Only blocks have lists here.
    if (whole?.block !== undefined && whole.item) {
      const { block } = whole
      const { list, key } = whole.item
      const listPath = blockFieldPath(block, list)
      const itemsIn = (content: EditedContent) =>
        itemsOf(
          content.blocks.find(({ key }) => key === block),
          list
        )
      openBlock(block, true)
      const next = keyNear(key, itemsIn(before), itemsIn(after))
      setTarget({
        focus: () =>
          next === undefined ? focusField(listPath) : focus(itemButton(next)),
      })
    } else if (whole?.block !== undefined) {
      const next = keyNear(whole.block, before.blocks, after.blocks)
      setTarget({ focus: () => focus(blockButton(next)) })
    } else if (block !== undefined && path === blockLocalesPath(block)) {
      setTarget({ focus: () => focus(blockMenuButton(block)) })
    } else {
      const original = originalPath(path)
      const place = placesOf(after, definition, blockTypes).find(
        ({ path }) => path === original
      )
      goTo({ ...place, path, locale: localeOf(path) })
      setTarget({
        focus: () => {
          const { activeElement } = document
          if (
            localeOf(path) !== undefined &&
            activeElement instanceof HTMLElement
          ) {
            // A translation goes by how it was when it got the focus.
            activeElement.blur()
          }
          if (!focusField(path)) {
            // The switch of a description's language is only in the summary.
            focus(
              block !== undefined
                ? blockButton(block)
                : activeElement instanceof HTMLElement
                  ? activeElement
                  : undefined
            )
          }
        },
      })
    }
  }
  const publishingText = t("storefrontStudio.editor.undo.publishing", {
    context: isPage ? undefined : "product",
  })
  const reasonNotToStep = isPublishing
    ? publishingText
    : isRestoring
      ? t("storefrontStudio.editor.publish.reasons.restoring")
      : chosen && t("storefrontStudio.editor.undo.viewing")
  /** What stops a publish stops a restore too, but for what there is to publish. */
  const { reason } = editor
  const reasonNotToRestore =
    reason === undefined || reason === "unchanged"
      ? isPublishing
        ? publishingText
        : undefined
      : t(`storefrontStudio.editor.publish.reasons.${reason}`)

  const translating: Translating | undefined = language && {
    language,
    originalName: languages?.original?.name,
    content,
    errors,
    edits: new Map(edits.map((edit) => [edit.place.path, edit])),
    onSettle: settle,
    translate: store.translate.bind(store),
  }
  /** Of the title for search engines, as the form shows it. */
  const searchTitle = translating
    ? translationOf(
        content,
        translationPath(ownFieldPath("seo_title"), translating.language.code)
      )?.value
    : content.fields.seo_title
  const searchHints = {
    seo_title: t("storefrontStudio.editor.search.length", {
      used: [...String(searchTitle ?? "")].length,
      about: SEARCH_TITLE_LENGTH,
    }),
    seo_image: t("storefrontStudio.editor.search.image"),
  }
  const searchTitleId = useId()
  /** The fields of the type: of a page those for search engines. */
  const ownFields = (hints?: Record<string, string>) =>
    translating ? (
      <TranslationFields
        // Each language has its own, and what is done there stays there.
        key={`own-${translating.language.code}`}
        group="content_types"
        definition={definition}
        pathOf={ownFieldPath}
        translating={translating}
        hints={hints}
      />
    ) : (
      <DefinitionFields
        group="content_types"
        definition={definition}
        values={content.fields}
        pathOf={ownFieldPath}
        errors={errors}
        hints={hints}
        onChange={(name, value, isTyped) =>
          store.change({ [ownFieldPath(name)]: value }, isTyped)
        }
      />
    )
  /** What is about the draft and stops nothing is only above its form. */
  const isForm = tab !== HISTORY

  return (
    <ImageSavedContext value={countImageSave}>
      <LanguagesContext value={languagesContext}>
        <EditorHeader>
          <EditorState
            title={title}
            state={state}
            reason={
              reason === "unchanged" && isSwitchedInSummary
                ? undefined
                : reason
            }
            doneText={doneText}
            selectors={
              <>
                <StorefrontSelect
                  className="sfs-editor-storefront"
                  storefronts={storefronts.shown}
                  current={storefronts.current}
                  onChoose={storefronts.choose}
                />
                {languages ? (
                  <LanguageSelect
                    languages={languages}
                    status={statuses}
                    refusedIn={new Set(Object.keys(refused).map(localeOf))}
                    current={language?.code}
                    onChoose={setLocale}
                  />
                ) : (
                  languagesQuery.isError && (
                    <LoadLanguages
                      isLoading={languagesQuery.isFetching}
                      onLoad={() => void languagesQuery.refetch()}
                    />
                  )
                )}
              </>
            }
            isPreparing={editor.isPreparing}
            onPublish={() => void review(isSwitchedInSummary)}
          />
        </EditorHeader>
        <EditorViews
          view={view}
          onView={setView}
          preview={
            <>
              {chosen && (
                <VersionBar
                  date={dayOf(chosen)}
                  reason={progress === "restoring" ? undefined : reasonNotToRestore}
                  isBusy={isSaving || progress === "restoring"}
                  onRestore={() => void restore(chosen)}
                />
              )}
              <Preview
                type={type}
                title={title}
                entry={entry}
                product={product}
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
              onFocusCapture={({ target }) => {
                lastPath.current =
                  target.closest<HTMLElement>("[data-path]")?.dataset.path ??
                  lastPath.current
              }}
            >
              <EditorNotices
                editor={editor}
                languageName={languageName}
                onGoTo={goTo}
                onRestoreAgain={() => restoring && void restore(restoring)}
              />
              {isForm && entry?.medusa_edits === null && (
                <UnknownEdits
                  inert={isInert}
                  onRetry={() => store.readEdits()}
                />
              )}
              {/* Until the languages are known, it is not known where they are. */}
              {isForm && !languagesQuery.isPending && shownEdits.length > 0 && (
                <EditsNotice
                  edits={shownEdits}
                  languages={
                    language
                      ? []
                      : [
                          ...new Set(
                            shownEdits.map(({ locale }) => languageName(locale))
                          ),
                        ]
                  }
                  inert={isInert}
                  onNext={goToEdit}
                />
              )}
              {isForm && !languagesQuery.isPending && !language && (
                <OtherEdits
                  edits={unsettled.filter(({ locale }) => !codes.includes(locale))}
                  content={content}
                  blockTypes={blockTypes}
                  languageName={languageName}
                  originalName={languages?.original?.name}
                  inert={isInert}
                  onSettle={settle}
                />
              )}
              {isForm && language && status && (
                <TranslationSummary
                  language={language}
                  originalName={languages?.original?.name}
                  status={status}
                  isHomepage={isHome}
                  inert={isInert}
                  onNext={() => goToMissing(language.code)}
                />
              )}
              <Tabs.Content
                value="content"
                className="sfs-editor-form"
                inert={isInert}
              >
                {product ? (
                  <>
                    <DescribedProductNotice product={product} />
                    {ownFields()}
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
                      hint={
                        isPublished
                          ? undefined
                          : t("storefrontStudio.editor.titleHint")
                      }
                    >
                      {(control) => (
                        <Input
                          {...control}
                          ref={titleInput}
                          className="sfs-input"
                          autoComplete="off"
                          placeholder={t("storefrontStudio.editor.titleExample")}
                          value={content.title}
                          onChange={(event) => changeTitle(event.target.value)}
                        />
                      )}
                    </FormField>
                    {!isPublished && (
                      <>
                        <AddressField
                          label={t("storefrontStudio.editor.address.title")}
                          slug={content.slug}
                          placeholder={t(
                            "storefrontStudio.editor.address.example"
                          )}
                          error={errors.slug}
                          onChange={(slug) => {
                            followsTitle.current = false
                            store.change({ slug }, true)
                          }}
                          hint={
                            followsTitle.current
                              ? t("storefrontStudio.editor.address.hint")
                              : undefined
                          }
                        />
                        <div className="sfs-editor-line-between border-b" />
                      </>
                    )}
                  </>
                )}
                <BlockList
                  key={`blocks-${language?.code}`}
                  blockTypes={blockTypes}
                  blocks={content.blocks}
                  stored={stored.blocks}
                  refused={refused}
                  problems={problemByPath}
                  hasTitle={!isPage || !isPublished}
                  translating={translating}
                  openKeys={openBlocks}
                  onOpenChange={openBlock}
                  store={store}
                />
              </Tabs.Content>
              {isPage && (
                <Tabs.Content
                  value="settings"
                  className="sfs-editor-form"
                  inert={isInert}
                >
                  <AddressSettings
                    content={content}
                    languages={languages}
                    isPublished={isPublished}
                    errors={errors}
                    onChange={(path, slug) =>
                      store.change({ [path]: slug }, true)
                    }
                  />
                  <LanguageSwitches
                    languages={languages?.languages ?? []}
                    status={statuses}
                    isHomepage={isHome}
                    onChange={(code, isOn) =>
                      store.change({
                        [translationPath("is_enabled", code)]: isOn,
                      })
                    }
                  />
                  <ChannelsField
                    ids={content.sales_channel_ids}
                    error={errors.sales_channel_ids}
                    onChange={(sales_channel_ids) =>
                      store.change({ sales_channel_ids })
                    }
                  />
                  {/* Only these follow the language that is chosen. */}
                  <SettingsSection
                    key={`search-${language?.code}`}
                    id={searchTitleId}
                    title={t("storefrontStudio.editor.search.title")}
                  >
                    {ownFields(searchHints)}
                  </SettingsSection>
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
          {!editor.lastStep && state.restored && restoring && (
            <p>
              {t("storefrontStudio.editor.history.restored", {
                date: dayOf(restoring),
              })}
            </p>
          )}
        </div>
        {entry &&
          progress === "live" &&
          (product ? (
            <LiveDescriptionMessage
              title={doneText}
              product={product}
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
              product={product}
              entry={entry}
              content={content}
              definition={definition}
              blockTypes={blockTypes}
              languages={languages}
              status={statuses}
              languageName={languageName}
              isHomepage={isHome}
              onPublish={(switched) => {
                editor.setReviewing(false)
                if (Object.keys(switched).length > 0) {
                  store.change(switched)
                }
                void store.publish()
              }}
              onClose={() => editor.setReviewing(false)}
            />
          )}
          {isAskingToRestore && restoring && (
            <RestorePrompt
              date={dayOf(restoring)}
              onCancel={() => setAskingToRestore(false)}
              onConfirm={() => {
                setAskingToRestore(false)
                void store.restore(restoring.number)
              }}
            />
          )}
        </EditorDialogs>
      </LanguagesContext>
    </ImageSavedContext>
  )
}

/** What is edited, by its name, and that name in the texts about its publish. */
function useTitles(pageTitle: string, product: EditedProduct | undefined) {
  const { t } = useTranslation()
  if (!product) {
    const title = asShown(pageTitle) || t("storefrontStudio.editor.untitled")
    return {
      title,
      summaryTitle: t("storefrontStudio.editor.publish.summary.title", { title }),
      doneText: t("storefrontStudio.editor.publish.done", { title }),
    }
  }
  const { name } = product
  const isSeen = product.product?.status === "published"
  const text = (key: string) =>
    name === undefined
      ? t(`storefrontStudio.products.editor.${key}NoName`)
      : t(`storefrontStudio.products.editor.${key}`, { title: name })
  return {
    title:
      name ??
      // It is there in a moment.
      (product.state === "loading"
        ? "…"
        : t("storefrontStudio.products.editor.title")),
    summaryTitle: text("publish"),
    // Visitors cannot see it as long as its product is not published.
    doneText: text(isSeen ? "live" : "published"),
  }
}

/**
 * The draft does not say whether its address was changed by hand, so one that
 * still is what the title gives counts as not changed.
 */
const hasSuggestedSlug = ({ title, slug }: { title: string; slug: string }) =>
  slug === suggestSlug(title)

/**
 * Whether the stored draft has changes that are not published. One that was restored
 * counts as such until it is published, even if nothing was changed since.
 */
const hasUnpublished = (
  { status, draft }: Entry,
  { newestRevision }: ChosenVersion
): boolean =>
  // An entry that is offline has only this to tell it by.
  status === "draft"
    ? draft.revision !== newestRevision
    : status === "changed"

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
