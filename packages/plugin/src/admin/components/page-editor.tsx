import { HandleInput } from "@medusajs/dashboard/components"
import { ExclamationCircle } from "@medusajs/icons"
import {
  Alert,
  Button,
  FocusModal,
  Input,
  Skeleton,
  Tabs,
  Text,
} from "@medusajs/ui"
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react"
import { useTranslation } from "react-i18next"
import { useHref, useLocation, useNavigate } from "react-router-dom"
import type { ContentError } from "../../definitions"
import { suggestSlug } from "../../definitions/slug"
import { DraftStore, type DraftState } from "../lib/draft-store"
import {
  readEntry,
  sendDraft,
  useOpenedEntry,
  useRefreshLists,
  type Entry,
  type LoadedEntry,
  type OpenedEntry,
} from "../lib/entries"
import { PAGES_PATH } from "../lib/sections"
import { isRefusal, useErrorText } from "../lib/use-error-text"
import { useFailureText } from "../lib/use-failure-text"
import { useLeaveGuard } from "../lib/use-leave-guard"
import { usePageTitle } from "../lib/use-page-title"
import { AskPrompt } from "./ask-prompt"
import { BlockList } from "./block-list"
import { ChangesDrawer } from "./changes-drawer"
import { ChannelsField } from "./channels-field"
import { DefinitionFields } from "./definition-fields"
import { FormField } from "./form-field"
import { StatusMark } from "./status-mark"

const TYPE = "page"

/** The button that opens a new page, which the list always has. */
export const CREATE_BUTTON_ID = "sfs-create-page"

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
      >
        {opened.data ? (
          <Editor opened={opened.data} onCreated={onCreated} />
        ) : (
          <>
            <FocusModal.Header>
              <FocusModal.Title className="sr-only">
                {t("storefrontStudio.editor.title")}
              </FocusModal.Title>
            </FocusModal.Header>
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
  const pageTitle = usePageTitle()
  const [store] = useState(
    () =>
      new DraftStore<Entry>({
        entry: openedEntry,
        empty,
        send: sendDraft(TYPE),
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
  const { entry, content, refused, failure } = state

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
  const isPublished = everPublished || entry?.live != null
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
  const address = (
    <AddressField
      slug={content.slug}
      error={refused.slug}
      onChange={(slug) => {
        followsTitle.current = false
        store.change({ slug })
      }}
    />
  )

  return (
    <>
      <FocusModal.Header>
        <div className="sfs-editor-bar">
          <div className="sfs-editor-title">
            <FocusModal.Title asChild>
              <Text
                as="span"
                size="small"
                leading="compact"
                weight="plus"
                className="sfs-cut"
              >
                {pageTitle(content.title)}
              </Text>
            </FocusModal.Title>
            <StatusMark status={entry?.status ?? "draft"} />
          </div>
          <Progress state={state} />
        </div>
      </FocusModal.Header>
      <Tabs defaultValue="content" className="sfs-editor-tabs">
        <Tabs.List className="shrink-0 border-b px-4 py-2">
          <Tabs.Trigger value="content">
            {t("storefrontStudio.editor.tabs.content")}
          </Tabs.Trigger>
          <Tabs.Trigger value="settings">
            {t("storefrontStudio.editor.tabs.settings")}
          </Tabs.Trigger>
        </Tabs.List>
        <div className="sfs-editor-body">
          {failure && (
            <SaveFailure
              failure={failure}
              onRetry={() => void store.save()}
              onCreateAgain={() => void store.createAgain()}
              onShowChanges={() => setShowingChanges(true)}
            />
          )}
          <Tabs.Content value="content" className="sfs-editor-form">
            <FormField
              label={t("storefrontStudio.editor.titleField")}
              error={refused.title}
            >
              {(control) => (
                <Input
                  {...control}
                  ref={titleInput}
                  autoComplete="off"
                  value={content.title}
                  onChange={(event) => changeTitle(event.target.value)}
                />
              )}
            </FormField>
            {!isPublished && address}
            <BlockList
              blockTypes={blockTypes}
              blocks={content.blocks}
              refused={refused}
              openKeys={openBlocks}
              onOpenChange={openBlock}
              store={store}
            />
          </Tabs.Content>
          <Tabs.Content value="settings" className="sfs-editor-form">
            {address}
            <ChannelsField
              ids={content.sales_channel_ids}
              error={refused.sales_channel_ids}
              onChange={(sales_channel_ids) =>
                store.change({ sales_channel_ids })
              }
            />
            <DefinitionFields
              group="content_types"
              definition={definition}
              values={content.fields}
              errors={Object.fromEntries(
                definition.fields.map(({ name }) => [
                  name,
                  refused[`fields.${name}`],
                ])
              )}
              onChange={(name, value) =>
                store.change({ [`fields.${name}`]: value })
              }
            />
          </Tabs.Content>
        </div>
      </Tabs>
      {/* One question at a time: whoever leaves is asked about that first. */}
      {isShowingChanges && !guard.isLeaving && (
        <ChangesDrawer
          state={state}
          definition={definition}
          blockTypes={blockTypes}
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

const AddressField = ({
  slug,
  error,
  onChange,
}: {
  slug: string
  error: ContentError | undefined
  onChange: (slug: string) => void
}) => {
  const { t } = useTranslation()
  return (
    <FormField label={t("storefrontStudio.editor.address")} error={error}>
      {(control) => (
        <HandleInput
          {...control}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          value={slug}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </FormField>
  )
}

/** Whether all that is on the screen is saved. */
const Progress = ({
  state: { entry, progress },
}: {
  state: DraftState<Entry>
}) => {
  const { t } = useTranslation()
  // Of a new page nothing is saved yet, and nothing has to be.
  const isUntouched = !entry && progress === "saved"
  return (
    <Text
      size="small"
      leading="compact"
      role="status"
      className={
        progress === "incomplete" || progress === "failed"
          ? "shrink-0 text-ui-fg-error"
          : "shrink-0 text-ui-fg-muted"
      }
    >
      {!isUntouched && t(`storefrontStudio.editor.progress.${progress}`)}
    </Text>
  )
}

/** Why the changes are not saved, with what can be done about it. */
const SaveFailure = ({
  failure,
  onRetry,
  onCreateAgain,
  onShowChanges,
}: {
  failure: NonNullable<DraftState<Entry>["failure"]>
  onRetry: () => void
  onCreateAgain: () => void
  onShowChanges: () => void
}) => {
  const { t } = useTranslation()
  const failureText = useFailureText()
  const loginAddress = useHref("/login")
  const listAddress = useHref(PAGES_PATH)
  const { reason } = failure

  return (
    <Alert role="alert" variant="error">
      <div className="flex flex-col items-start gap-y-2">
        <p>
          {t("storefrontStudio.editor.failed")} {failureText(failure)}
        </p>
        <div className="flex flex-wrap gap-2">
          {reason === "signed_out" && (
            <NewTabButton address={loginAddress}>
              {t("storefrontStudio.editor.signIn")}
            </NewTabButton>
          )}
          {(reason === "no_answer" || reason === "signed_out") && (
            <FailureButton onClick={onRetry}>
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
          <FailureButton onClick={onShowChanges}>
            {t("storefrontStudio.editor.changes.show")}
          </FailureButton>
        </div>
      </div>
    </Alert>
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
  state: { failure },
  onStay,
  onLeave,
}: {
  state: DraftState<Entry>
  onStay: () => void
  onLeave: () => void
}) => {
  const { t } = useTranslation()
  const failureText = useFailureText()

  return (
    <AskPrompt
      title={t("storefrontStudio.editor.leave.title")}
      text={
        failure
          ?`${t("storefrontStudio.editor.leave.failed")} ${failureText(failure)}`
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
    <div role="status" className="sfs-editor-body">
      <span className="sr-only">{t("storefrontStudio.editor.loading")}</span>
      <div className="sfs-editor-form">
        <Skeleton style={{ height: 52 }} />
        <Skeleton style={{ height: 52 }} />
      </div>
    </div>
  )
}
