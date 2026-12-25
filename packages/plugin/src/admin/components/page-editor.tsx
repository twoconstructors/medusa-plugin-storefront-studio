import { ExclamationCircle } from "@medusajs/icons"
import {
  Button,
  FocusModal,
  Input,
  Skeleton,
  Tabs,
  Text,
} from "@medusajs/ui"
import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react"
import { useTranslation } from "react-i18next"
import { useHref, useLocation, useNavigate } from "react-router-dom"
import type { ContentError } from "../../definitions"
import { suggestSlug } from "../../definitions/slug"
import { countTexts } from "../../definitions/translation-counts"
import { asAddress, readAddress } from "../lib/address-input"
import {
  localeOf,
  originalPath,
  translationOf,
  translationPath,
} from "../lib/draft-parts"
import { DraftStore, type DraftState } from "../lib/draft-store"
import {
  publishDraft,
  readEntry,
  sendDraft,
  useOpenedEntry,
  useRefreshLists,
  type Entry,
  type LoadedEntry,
  type OpenedEntry,
} from "../lib/entries"
import { useLanguages } from "../lib/languages"
import { nextMissing, type Place } from "../lib/places"
import { errorsByPath, problemsOf } from "../lib/problems"
import { PAGES_PATH } from "../lib/sections"
import { withShortNames } from "../lib/short-names"
import { isRefusal, useErrorText } from "../lib/use-error-text"
import { useFailureText } from "../lib/use-failure-text"
import { useLeaveGuard } from "../lib/use-leave-guard"
import { asShown } from "../lib/use-page-title"
import { useShownStorefronts } from "../lib/use-storefronts"
import { AskPrompt } from "./ask-prompt"
import { BlockList } from "./block-list"
import { ChangesDialog } from "./changes-dialog"
import { ChannelsField } from "./channels-field"
import { DefinitionFields } from "./definition-fields"
import { EditorHeader, EditorState, PUBLISH_BUTTON_ID } from "./editor-header"
import { EditorViews } from "./editor-views"
import { focusField, FormField } from "./form-field"
import { LanguageSelect, LoadLanguages } from "./language-select"
import { LiveMessage } from "./live-message"
import { Notice } from "./notice"
import { Preview } from "./preview"
import { ProblemList } from "./problem-list"
import { SettingsSection } from "./settings-section"
import { StorefrontSelect } from "./storefront-select"
import {
  TranslationField,
  TranslationFields,
  type Translating,
} from "./translation-fields"
import { TranslationSummary } from "./translation-summary"

const TYPE = "page"

/** The button that opens a new page. The list has one, and never two. */
export const CREATE_BUTTON_ID = "sfs-create-page"

/** About how much of a title a search engine shows. */
const SEARCH_TITLE_LENGTH = 60

/**
 * The full-screen editor of a page, or without an id of a new one, over the list
 * that it was opened from. That list's search and filters stay in the address.
 */
export const PageEditor = ({
  pageId,
  onCreated,
}: {
  pageId: string | undefined
  onCreated: (pageId: string) => void
}) => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { search } = useLocation()
  const opened = useOpenedEntry(TYPE, pageId)
  const refreshLists = useRefreshLists()
  const [opener] = useState(() => document.activeElement)

  const close = () =>
    navigate({ pathname: PAGES_PATH, search }, { replace: true })

  // However it is left. The list is there again, but as it was before.
  useEffect(() => () => void refreshLists(), [])

  return (
    <FocusModal open onOpenChange={(isOpen) => !isOpen && close()}>
      <FocusModal.Content
        className="sfs-editor"
        aria-describedby={undefined}
        onCloseAutoFocus={(event) => {
          // Without a trigger of its own, the modal would drop the focus.
          event.preventDefault()
          const back =
            pageId !== undefined &&
            opener instanceof HTMLElement &&
            opener !== document.body &&
            opener.isConnected
              ? opener
              : document.getElementById(CREATE_BUTTON_ID)
          back?.focus()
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
          <Editor opened={opened.data} onCreated={onCreated} />
        ) : (
          <>
            <EditorHeader>
              <FocusModal.Title asChild>
                <h1 className="sr-only">{t("storefrontStudio.editor.title")}</h1>
              </FocusModal.Title>
            </EditorHeader>
            {opened.isError ? (
              <LoadFailure
                error={opened.error}
                isFetching={opened.isFetching}
                onRetry={() => opened.refetch()}
                onClose={close}
              />
            ) : (
              <Loading />
            )}
          </>
        )}
      </FocusModal.Content>
    </FocusModal>
  )
}

const Editor = ({
  opened: { definition, blockTypes, empty, entry: openedEntry, wasPublished },
  onCreated,
}: {
  opened: OpenedEntry
  onCreated: (pageId: string) => void
}) => {
  const { t } = useTranslation()
  const [store] = useState(
    () =>
      new DraftStore<Entry>({
        entry: openedEntry,
        empty,
        send: sendDraft(TYPE),
        publish: publishDraft,
        read: readEntry,
      })
  )
  useEffect(() => {
    const close = store.open()
    const retry = () => store.retry()
    window.addEventListener("online", retry)
    return () => {
      window.removeEventListener("online", retry)
      close()
    }
  }, [store])
  const state = useSyncExternalStore(store.subscribe, store.getState)
  const { entry, content, stored, refused, failure } = state
  const pageTitle =
    asShown(content.title) || t("storefrontStudio.editor.untitled")
  const isPublishing = state.progress === "publishing"

  const languagesQuery = useLanguages()
  const languages = languagesQuery.data && withShortNames(languagesQuery.data)
  const codes = languages?.languages.map(({ code }) => code) ?? []
  const [chosenLocale, setLocale] = useState<string>()
  /** The one that is translated into. It is the original's turn without one. */
  const language = languages?.languages.find(
    // Medusa's settings can remove it at any time.
    ({ code }) => code === chosenLocale
  )
  const languageName = (code: string) =>
    languages?.languages.find((language) => language.code === code)?.name ??
    code
  const statuses = countTexts(content, codes, {
    type: definition,
    blockTypes,
  }).map((counts) => ({
    ...counts,
    is_enabled: content.translations[counts.locale]?.is_enabled ?? true,
  }))
  const status = statuses.find(({ locale }) => locale === language?.code)

  const problems = problemsOf(state, definition, blockTypes, codes)
  const problemByPath = errorsByPath(problems)
  /** Told while editing. What is stored is older than what is typed now. */
  const warning =
    content.slug === stored.slug
      ? state.warnings.find(({ path }) => path === "slug")
      : undefined
  /** By path. A refused value is not even saved, so that comes first. */
  const errors: Record<string, ContentError> = {
    ...(warning && { slug: warning }),
    ...problemByPath,
    ...refused,
  }

  const [isShowingChanges, setShowingChanges] = useState(false)
  useEffect(() => {
    if (failure?.reason === "conflict") {
      setShowingChanges(true)
    }
  }, [failure])

  const guard = useLeaveGuard(store, entry && `${PAGES_PATH}/${entry.id}`)
  useEffect(() => {
    // The connection came back while it was asking.
    if (guard.isAsking && !store.isUnsaved()) {
      guard.leave()
    }
  }, [guard.isAsking, state])
  const createdId = openedEntry ? undefined : entry?.id
  useEffect(() => {
    // Not on the way out, which this would call off.
    if (createdId !== undefined && !guard.isLeaving) {
      onCreated(createdId)
    }
  }, [createdId, guard.isLeaving])

  const titleInput = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!openedEntry) {
      titleInput.current?.focus()
    }
  }, [])

  // Here, because the list is gone while another tab is shown.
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
  /** Live now, or ever. The address is in Settings then, and before in Content. */
  const isPublished = everPublished || isLive
  useEffect(() => {
    // It stays so when someone takes the page offline.
    if (isLive) {
      setEverPublished(true)
    }
  }, [isLive])

  const storefronts = useShownStorefronts(entry)
  /** On a phone, the form and the preview take turns. Elsewhere both are there. */
  const [view, setView] = useState("edit")
  const [tab, setTab] = useState("content")
  const problemList = useRef<HTMLDivElement>(null)
  /** Changes when a publish was refused or failed. */
  const [refusal, setRefusal] = useState<object>()
  useEffect(() => {
    if (!isPublishing && (failure || problems.length > 0)) {
      // The form says why, and only what is shown can get the focus.
      setView("edit")
      setRefusal({})
    }
  }, [isPublishing])
  useEffect(() => problemList.current?.focus(), [refusal])
  const [target, setTarget] = useState<{ path: string }>()
  useEffect(() => {
    if (target) {
      // A tab has its fields only a moment after it was opened.
      const frame = requestAnimationFrame(() => focusField(target.path))
      return () => cancelAnimationFrame(frame)
    }
  }, [target])
  const goTo = ({ path, block, locale }: Place) => {
    const isInContent =
      block !== undefined ||
      originalPath(path) === "title" ||
      (path === "slug" && !isPublished)
    setLocale(locale)
    setTab(isInContent ? "content" : "settings")
    if (block) {
      openBlock(block.key, true)
    }
    setTarget({ path })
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

  const followsTitle = useRef(hasSuggestedSlug(content))
  const loadNewer = (newer: LoadedEntry) => {
    store.replace(newer.entry)
    setEverPublished(newer.wasPublished)
    followsTitle.current = hasSuggestedSlug(newer.entry.draft)
    setShowingChanges(false)
  }
  const changeTitle = (title: string) =>
    store.change({
      title,
      ...(followsTitle.current &&
        !isPublished && { slug: suggestSlug(title) }),
    })
  const addressProps = {
    slug: content.slug,
    error: errors.slug,
    onChange: (slug: string) => {
      followsTitle.current = false
      store.change({ slug })
    },
  }
  const translating: Translating | undefined = language && {
    language,
    originalName: languages?.original?.name,
    content,
    errors,
    translate: store.translate.bind(store),
  }
  /** Of the title for search engines, as the form shows it. */
  const searchTitle = translating
    ? translationOf(
        content,
        translationPath(fieldPath("seo_title"), translating.language.code)
      )?.value
    : content.fields.seo_title
  const searchHints = {
    seo_title: t("storefrontStudio.editor.search.length", {
      used: [...String(searchTitle ?? "")].length,
      about: SEARCH_TITLE_LENGTH,
    }),
  }
  const addressTitleId = useId()
  const searchTitleId = useId()

  return (
    <>
      <EditorHeader>
        <EditorState
          title={pageTitle}
          state={state}
          reason={reasonNotToPublish(state)}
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
          onPublish={() => void store.publish()}
        />
      </EditorHeader>
      <EditorViews
        view={view}
        onView={setView}
        preview={
          <Preview
            type={TYPE}
            title={pageTitle}
            entry={entry}
            locale={language?.code}
            storefronts={storefronts}
          />
        }
      >
        <Tabs value={tab} onValueChange={setTab} className="sfs-editor-tabs">
          <div className="sfs-editor-tab-bar border-b">
            <Tabs.List>
              <Tabs.Trigger value="content">
                {t("storefrontStudio.editor.tabs.content")}
              </Tabs.Trigger>
              <Tabs.Trigger value="settings">
                {t("storefrontStudio.editor.tabs.settings")}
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
            {/* The dialog says the same, and offers the same. */}
            {failure && !(isShowingChanges && failure.reason === "conflict") && (
              <FailureNotice
                state={state}
                failure={failure}
                onRetry={() => void store.save()}
                onPublishAgain={() => {
                  // The button that was used is gone in a moment.
                  document.getElementById(PUBLISH_BUTTON_ID)?.focus()
                  void store.publish()
                }}
                onCreateAgain={() => void store.createAgain()}
                onShowChanges={() => setShowingChanges(true)}
              />
            )}
            {problems.length > 0 && (
              <ProblemList
                ref={problemList}
                problems={problems}
                blockTypes={blockTypes}
                blocks={content.blocks}
                languageName={languageName}
                inert={isPublishing}
                onGoTo={goTo}
              />
            )}
            {language && status && (
              <TranslationSummary
                language={language}
                originalName={languages?.original?.name}
                status={status}
                inert={isPublishing}
                onNext={() => goToMissing(language.code)}
              />
            )}
            <Tabs.Content
              value="content"
              className="sfs-editor-form"
              inert={isPublishing}
            >
              {translating ? (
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
                        {...addressProps}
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
                refused={refused}
                problems={problemByPath}
                hasTitle={!isPublished}
                translating={translating}
                openKeys={openBlocks}
                onOpenChange={openBlock}
                store={store}
              />
            </Tabs.Content>
            <Tabs.Content
              value="settings"
              className="sfs-editor-form"
              inert={isPublishing}
            >
              {!translating && (
                <>
                  {isPublished && (
                    <SettingsSection
                      id={addressTitleId}
                      title={t("storefrontStudio.editor.address.title")}
                      text={t("storefrontStudio.editor.address.text")}
                    >
                      <AddressField {...addressProps} isLabelHidden />
                    </SettingsSection>
                  )}
                  <ChannelsField
                    ids={content.sales_channel_ids}
                    error={errors.sales_channel_ids}
                    onChange={(sales_channel_ids) =>
                      store.change({ sales_channel_ids })
                    }
                  />
                </>
              )}
              <SettingsSection
                key={`search-${language?.code}`}
                id={searchTitleId}
                title={t("storefrontStudio.editor.search.title")}
              >
                {translating ? (
                  <TranslationFields
                    group="content_types"
                    definition={definition}
                    pathOf={fieldPath}
                    translating={translating}
                    hints={searchHints}
                  />
                ) : (
                  <DefinitionFields
                    group="content_types"
                    definition={definition}
                    values={content.fields}
                    pathOf={fieldPath}
                    errors={errors}
                    hints={searchHints}
                    onChange={(name, value) =>
                      store.change({ [fieldPath(name)]: value })
                    }
                  />
                )}
              </SettingsSection>
              {translating && (
                <span className="sfs-hint text-ui-fg-muted">
                  {t("storefrontStudio.editor.translate.settings")}
                </span>
              )}
            </Tabs.Content>
          </div>
        </Tabs>
      </EditorViews>
      {entry && state.progress === "live" && (
        <LiveMessage
          title={pageTitle}
          entry={entry}
          storefront={storefronts.current}
        />
      )}
      {/* One question at a time: whoever leaves is asked about that first. */}
      {isShowingChanges && !guard.isLeaving && (
        <ChangesDialog
          state={state}
          definition={definition}
          blockTypes={blockTypes}
          languageName={languageName}
          onLoad={loadNewer}
          onClose={() => setShowingChanges(false)}
        />
      )}
      {guard.isAsking && (
        <LeavePrompt
          state={state}
          onStay={guard.stay}
          onLeave={guard.leave}
        />
      )}
    </>
  )
}

/**
 * The draft does not say whether its address was changed by hand, so one that
 * still is what the title gives counts as not changed.
 */
const hasSuggestedSlug = ({ title, slug }: { title: string; slug: string }) =>
  slug === suggestSlug(title)

const fieldPath = (name: string) => `fields.${name}`

/** The key of why the page cannot be published now, if it cannot. */
function reasonNotToPublish({
  entry,
  refused,
  progress,
  failure,
  failed,
  isBlocked,
}: DraftState<Entry>): string | undefined {
  if (progress === "publishing" || progress === "saving") {
    return undefined
  }
  if (failure && (failed === "save" || isBlocked)) {
    return "notSaved"
  }
  if (failure?.reason === "conflict") {
    return "notNewest"
  }
  if (Object.keys(refused).length > 0) {
    return "refused"
  }
  if (!entry) {
    return "empty"
  }
  return entry.status === "published" ? "unchanged" : undefined
}

const AddressField = ({
  slug,
  error,
  hint,
  isLabelHidden,
  onChange,
}: {
  slug: string
  error: ContentError | undefined
  hint?: string
  isLabelHidden?: boolean
  onChange: (slug: string) => void
}) => {
  const { t } = useTranslation()
  return (
    <FormField
      label={t("storefrontStudio.editor.address.title")}
      path="slug"
      error={error}
      hint={hint}
      isLabelHidden={isLabelHidden}
    >
      {(control) => (
        <Input
          {...control}
          className="sfs-input"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder={t("storefrontStudio.editor.address.example")}
          value={asAddress(slug)}
          onChange={({ target }) => {
            const { value, selectionStart } = target
            const read = readAddress(value, selectionStart ?? value.length, slug)
            const shown = asAddress(read.slug)
            if (value !== shown) {
              // Before React does it, which would move the cursor to the end.
              target.value = shown
              target.setSelectionRange(read.caret, read.caret)
            }
            onChange(read.slug)
          }}
        />
      )}
    </FormField>
  )
}

/**
 * Why the changes are not saved, or the page is not published, with what can be
 * done about it.
 */
const FailureNotice = ({
  state,
  failure,
  onRetry,
  onPublishAgain,
  onCreateAgain,
  onShowChanges,
}: {
  state: DraftState<Entry>
  failure: NonNullable<DraftState<Entry>["failure"]>
  onRetry: () => void
  onPublishAgain: () => void
  onCreateAgain: () => void
  onShowChanges: () => void
}) => {
  const { t } = useTranslation()
  const failureText = useFailureText()
  const loginAddress = useHref("/login")
  const listAddress = useHref(PAGES_PATH)
  const { reason } = failure
  const { failed } = state
  const isUnsaved = failed === "save" || state.isBlocked

  return (
    <Notice role="alert">
      <div className="flex flex-col items-start gap-y-2">
        <p>
          {t(`storefrontStudio.editor.failed.${failed}`)}{" "}
          {isUnsaved &&
            failed !== "save" &&
            `${t("storefrontStudio.editor.failed.save")} `}
          {failureText(failure, state)}
        </p>
        <div className="flex flex-wrap gap-2">
          {reason === "signed_out" && (
            <NewTabButton address={loginAddress}>
              {t("storefrontStudio.editor.signIn")}
            </NewTabButton>
          )}
          {(reason === "no_answer" || reason === "signed_out") && (
            <FailureButton
              // What was typed after a publish is saved, but not published unasked.
              onClick={isUnsaved ? onRetry : onPublishAgain}
            >
              {t("storefrontStudio.list.tryAgain")}
            </FailureButton>
          )}
          {reason === "maybe_created" && (
            <>
              <NewTabButton address={listAddress}>
                {t("storefrontStudio.editor.openList")}
              </NewTabButton>
              <FailureButton onClick={onCreateAgain}>
                {t("storefrontStudio.editor.createAgain")}
              </FailureButton>
            </>
          )}
          {isUnsaved ? (
            <FailureButton onClick={onShowChanges}>
              {t("storefrontStudio.editor.changes.show")}
            </FailureButton>
          ) : (
            reason === "conflict" && (
              <FailureButton onClick={onShowChanges}>
                {failure.savedBy
                  ? t("storefrontStudio.editor.conflict.load", {
                      name: failure.savedBy,
                    })
                  : t("storefrontStudio.editor.conflict.loadNoName")}
              </FailureButton>
            )
          )}
        </div>
      </div>
    </Notice>
  )
}

const FailureButton = ({
  onClick,
  children,
}: {
  onClick: () => void
  children: ReactNode
}) => (
  <Button type="button" size="small" variant="secondary" onClick={onClick}>
    {children}
  </Button>
)

/** Opens beside the editor, which keeps what is not saved. */
const NewTabButton = ({
  address,
  children,
}: {
  address: string
  children: ReactNode
}) => (
  <Button asChild size="small" variant="secondary">
    <a href={address} target="_blank" rel="noreferrer">
      {children}
    </a>
  </Button>
)

/** Before changes are lost that could not be saved. */
const LeavePrompt = ({
  state,
  onStay,
  onLeave,
}: {
  state: DraftState<Entry>
  onStay: () => void
  onLeave: () => void
}) => {
  const { t } = useTranslation()
  const failureText = useFailureText()
  const { failure } = state

  return (
    <AskPrompt
      title={t("storefrontStudio.editor.leave.title")}
      text={
        failure
          ? `${t("storefrontStudio.editor.leave.failed")} ${failureText(failure, state)}`
          : t("storefrontStudio.editor.leave.incomplete")
      }
      cancel={t("storefrontStudio.editor.leave.stay")}
      action={t("storefrontStudio.editor.leave.leave")}
      onCancel={onStay}
      onConfirm={onLeave}
    />
  )
}

const LoadFailure = ({
  error,
  isFetching,
  onRetry,
  onClose,
}: {
  error: unknown
  isFetching: boolean
  onRetry: () => void
  onClose: () => void
}) => {
  const { t } = useTranslation()
  const errorText = useErrorText()
  const isMissing = isRefusal(error) && error.status === 404

  return (
    <Message
      title={t(
        isMissing
          ? "storefrontStudio.editor.missing.title"
          : "storefrontStudio.editor.error"
      )}
      text={
        isMissing
          ? t("storefrontStudio.editor.missing.text")
          : errorText(error)
      }
    >
      {isMissing ? (
        <Button size="small" variant="secondary" onClick={onClose}>
          {t("storefrontStudio.editor.missing.back")}
        </Button>
      ) : (
        <Button
          size="small"
          variant="secondary"
          isLoading={isFetching}
          onClick={onRetry}
        >
          {t("storefrontStudio.list.tryAgain")}
        </Button>
      )}
    </Message>
  )
}

const Message = ({
  title,
  text,
  children,
}: {
  title: string
  text: string
  children: ReactNode
}) => (
  <div
    role="alert"
    className="flex flex-1 flex-col items-center justify-center gap-y-4 px-6"
    style={{ textAlign: "center" }}
  >
    <div className="flex flex-col items-center gap-y-1">
      <ExclamationCircle className="text-ui-fg-subtle" />
      <Text size="small" leading="compact" weight="plus">
        {title}
      </Text>
      <Text size="small" className="text-ui-fg-muted">
        {text}
      </Text>
    </div>
    {children}
  </div>
)

const Loading = () => {
  const { t } = useTranslation()
  return (
    <div className="sfs-editor-main">
      <div role="status" className="sfs-editor-panel">
        <div className="sfs-editor-tab-bar border-b" />
        <span className="sr-only">{t("storefrontStudio.editor.loading")}</span>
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
}
