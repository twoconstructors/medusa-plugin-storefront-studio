import { Button, toast } from "@medusajs/ui"
import {
  use,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react"
import { flushSync } from "react-dom"
import { useTranslation } from "react-i18next"
import { useHref } from "react-router-dom"
import type { ContentError } from "../../definitions"
import { useContentPermissions } from "../lib/api/content-permissions"
import { withEveryField } from "../lib/texts/definitions"
import {
  addressAt,
  originalPath,
  ownPath,
  partOf,
  type DraftParts,
  type EditedContent,
} from "../lib/draft/draft-parts"
import {
  DraftStore,
  type CreateEntry,
  type DraftState,
  type SendDraft,
  type Undone,
} from "../lib/draft/draft-store"
import { EditedTypeContext } from "../lib/draft/edited-type"
import {
  SETTINGS,
  publishDraft,
  readEntry,
  readVersion,
  restoreVersion,
  scheduleDraft,
  type Entry,
  type LoadedEntry,
  type OpenedEntry,
} from "../lib/api/entries"
import { isSame } from "../lib/draft/is-same"
import { misfitErrors, misfitsIn } from "../lib/draft/leftovers"
import { editsOf } from "../lib/draft/medusa-edits"
import { MENU } from "../lib/api/menus"
import { touched } from "../lib/api/query-keys"
import { useRefresh } from "../lib/api/request"
import { losesOutdated, outdatedPaths } from "../lib/draft/outdated"
import type { Place } from "../lib/draft/places"
import { errorsByPath, problemsOf, type Problem } from "../lib/draft/problems"
import type { ScheduledTimes } from "../lib/schedule"
import { listPath } from "../lib/sections"
import { useScheduledAt } from "../lib/texts/use-edited-at"
import { useFailureText } from "../lib/texts/use-failure-text"
import { useLeaveGuard } from "../lib/hooks/use-leave-guard"
import { useScheduleNews } from "../lib/api/use-schedule-news"
import { useUndoKeys } from "../lib/hooks/use-undo-keys"
import { AskPrompt } from "./ask-prompt"
import { ChangesDialog } from "./changes-dialog"
import type { SettleEdit } from "./edit-choice"
import { PUBLISH_BUTTON_ID } from "./editor-header"
import { focusField } from "./form-field"
import { Notice } from "./notice"
import { ProblemList } from "./problem-list"
import { SCHEDULE_BUTTON_ID } from "./schedule-card"
import { ScheduleDrawer } from "./schedule-drawer"
import { Tip, TipTitle } from "./tip"
import { UndoneMessage, type UndoKind } from "./undo-buttons"
import { useTypeTexts } from "../lib/texts/type-texts"

/**
 * What every form of a draft needs, whatever it looks like: the draft that saves
 * itself, what is wrong with it and where, the way to a publish by its summary, undo
 * and redo with the keyboard, and the question before unsaved changes are lost.
 * `EditorNotices` and `EditorDialogs` show their part of it.
 */
export function useDraftEditor({
  opened: { definition, blockTypes, empty, entry: openedEntry },
  create,
  send,
  codes,
  addressOf,
  isViewing = false,
  isSwitchedInSummary = false,
  onRefused,
  onUndone,
}: {
  opened: OpenedEntry
  /** For an entry that is created before its content is sent. */
  create?: CreateEntry<Entry>
  send: SendDraft<Entry>
  /** Of the languages that the form can show. */
  codes: string[]
  /** Where the entry is edited, if a new one gets an address of its own. */
  addressOf?: (entry: Entry) => string
  /** Whether something else than the draft is shown, so that it is not changed. */
  isViewing?: boolean
  /**
   * Whether the summary is the only place that switches a language, because the form
   * has no such switches. It then opens for what is live as it is too.
   */
  isSwitchedInSummary?: boolean
  /** Before the reason gets the focus, which has to be shown for that. */
  onRefused?: () => void
  /** After an undo or a redo, to give the focus to where it was. */
  onUndone: (undone: Undone) => void
}) {
  const [store] = useState(
    () =>
      new DraftStore<Entry>({
        entry: openedEntry,
        empty,
        create,
        send,
        publish: publishDraft,
        schedule: scheduleDraft,
        restore: restoreVersion,
        read: readEntry,
        readVersion,
        withEveryField: (content) =>
          withEveryField(content, definition, blockTypes),
        isForGood: (() => {
          // The stored draft is the same during many changes.
          let known: { stored: EditedContent; paths: string[] } | undefined
          return (before, after, stored) => {
            if (known?.stored !== stored) {
              const paths = outdatedPaths(stored, definition, blockTypes)
              known = { stored, paths }
            }
            return losesOutdated(known.paths, before, after, stored)
          }
        })(),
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
  const { entry, content, stored, refused, failure, progress } = state
  useScheduleNews(store, entry)
  const refreshPublished = useRefresh(touched.published)
  const onPublished = useEffectEvent(() => {
    // A new entry has `null` with its first save.
    if ((entry?.published_at ?? null) !== (openedEntry?.published_at ?? null)) {
      void refreshPublished()
    }
  })
  // Also by its schedule, and once a lost answer is made up for.
  useEffect(() => onPublished(), [entry?.published_at])

  const edits = editsOf(
    // `null` when Medusa's texts could not be read.
    entry?.medusa_edits ?? [],
    content,
    definition,
    blockTypes,
    codes
  )
  const problems = problemsOf(
    state,
    definition,
    blockTypes,
    codes,
    entry?.medusa_edits ? edits : undefined
  )
  /** The same as long as they are, which another list of them is not. */
  const allCodes = codes.join()
  const misfits = useMemo(
    () =>
      misfitsIn(
        stored,
        definition,
        blockTypes,
        allCodes === "" ? [] : allCodes.split(",")
      ),
    [stored, definition, blockTypes, allCodes]
  )
  /** Also before a publish, which would refuse what no longer fits or exists. */
  const problemByPath = {
    ...misfitErrors(misfits, content, stored),
    ...missingImages(state),
    ...errorsByPath(problems),
  }
  /**
   * Of the addresses, told while editing. What is stored is older than what is
   * typed now.
   */
  const { scheduled } = entry ?? {}
  const warnings = [
    // Of the time at which it was to go live, as long as that draft is the newest.
    ...(scheduled?.refusal && scheduled.revision === entry?.draft.revision
      ? scheduled.refusal.errors
      : []),
    ...state.warnings,
  ].filter(
    ({ path }) =>
      originalPath(path) === "slug" &&
      addressAt(content, path) === addressAt(stored, path)
  )
  /** By path. A refused value is not even saved, so that comes first. */
  const errors: Record<string, ContentError> = {
    ...Object.fromEntries(warnings.map((warning) => [warning.path, warning])),
    ...problemByPath,
    ...refused,
  }

  const [isShowingChanges, setShowingChanges] = useState(false)
  const [lastFailure, setLastFailure] = useState<typeof failure>()
  if (failure !== lastFailure) {
    setLastFailure(failure)
    if (failure?.reason === "conflict") {
      setShowingChanges(true)
    }
  }

  const guard = useLeaveGuard(store, entry && addressOf?.(entry))
  const leaveOnceSaved = useEffectEvent(() => {
    if (guard.isAsking && !store.isUnsaved()) {
      guard.leave()
    }
  })
  // The connection can come back while it is asking.
  useEffect(() => leaveOnceSaved(), [guard.isAsking, state])

  const problemList = useRef<HTMLDivElement>(null)
  /** Changes when a publish or a restore was refused or failed. */
  const [refusal, setRefusal] = useState<object>()
  /** The form says why, and only what is shown can get the focus. */
  const showRefusal = () => {
    onRefused?.()
    setRefusal({})
  }
  const isGoingLive = progress === "publishing" || progress === "scheduling"
  const isBusy = isGoingLive || progress === "restoring"
  const onDone = useEffectEvent(() => {
    if (failure || problems.length > 0) {
      showRefusal()
    }
  })
  useEffect(() => {
    if (!isBusy) {
      // The answer is there, and the list of its reasons has to be drawn to get the focus.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      onDone()
    }
  }, [isBusy])
  useEffect(() => problemList.current?.focus(), [refusal])

  const [isPreparing, setPreparing] = useState(false)
  /** Whether the summary is open, from which it is published. */
  const [isReviewing, setReviewing] = useState(false)
  /** The times that were sent last, until something goes live or is scheduled. */
  const [attempt, setAttempt] = useState<ScheduledTimes>()
  /** With which times the summary opens. Missing when it is for now. */
  const [times, setTimes] = useState<Pick<ScheduledTimes, "starts_at" | "ends_at">>()
  const review = async (
    alsoUnchanged = false,
    times: Pick<ScheduledTimes, "starts_at" | "ends_at"> | undefined = attempt
  ) => {
    setPreparing(true)
    const isReady = await (alsoUnchanged ? store.settle() : store.prepare())
    setPreparing(false)
    if (isReady) {
      setTimes(times)
      setReviewing(true)
    } else if (store.isUnsaved() || store.getState().failure) {
      // Otherwise it is live already, as it is.
      showRefusal()
    }
  }
  const { t } = useTranslation()
  const scheduledAt = useScheduledAt()
  const [scheduleNews, setScheduleNews] = useState("")
  /** Once on the screen, and in the editor, because nothing outside of it is read. */
  const tellSchedule = (text: string) => {
    setAttempt(undefined)
    toast.success(text)
    setScheduleNews(text)
  }
  /**
   * From the summary, with the languages that were switched there. With times, it is
   * only scheduled.
   */
  const publish = async (switched: DraftParts, times?: ScheduledTimes) => {
    setReviewing(false)
    setScheduleNews("")
    setAttempt(times)
    if (Object.keys(switched).length > 0) {
      store.change(switched)
    }
    if (!times) {
      void store.publish()
    } else if (await store.schedule(times)) {
      tellSchedule(
        t("storefrontStudio.schedule.done", {
          time: scheduledAt.withWeekday(new Date(times.starts_at)),
        })
      )
    }
  }
  const [isChangingTime, setChangingTime] = useState(false)
  const { missing, isLoading } = useContentPermissions()
  /** What the user may not do that each change needs: store the entry, or save it. */
  const forbidden = entry ? missing("update") : missing("create", "update")
  const reason = forbidden ? "forbidden" : reasonNotToPublish(state)

  /** What gives the focus to the place that was asked for. */
  const [target, setTarget] = useState<{ focus: () => void }>()
  useEffect(() => {
    if (target) {
      // A tab has its fields only a moment after it was opened.
      const frame = requestAnimationFrame(() => target.focus())
      return () => cancelAnimationFrame(frame)
    }
  }, [target])

  const settle: SettleEdit = ({ place: { path }, medusa, usable }, choice) => {
    // The field has to be there to get the focus.
    flushSync(() => {
      if (choice === "draft") {
        store.keepOver(path, medusa)
      } else if (usable !== undefined) {
        store.takeOver(path, usable)
      }
    })
    if (!focusField(path)) {
      // It has none: on to what is left to settle, or to what comes after that.
      const next =
        document.querySelector<HTMLElement>(".sfs-edit button") ??
        document.getElementById(PUBLISH_BUTTON_ID)
      next?.focus()
    }
  }

  const [lastStep, setLastStep] = useState<{
    kind: UndoKind
    undone: Undone
    count: number
  }>()
  const step = (kind: UndoKind) => {
    const undone =
      store.isBusy() || state.isRestoring || isViewing
        ? undefined
        : kind === "undo"
          ? store.undo()
          : store.redo()
    if (undone) {
      setLastStep((last) => ({ kind, undone, count: (last?.count ?? 0) + 1 }))
      onUndone(undone)
    }
  }
  useUndoKeys(step)

  return {
    definition,
    blockTypes,
    store,
    state,
    edits,
    /** The texts that were edited in Medusa, and that stop a publish. */
    unsettled: edits.filter(({ isSettled }) => !isSettled),
    settle,
    problems,
    problemByPath,
    problemList,
    errors,
    /** What is typed while the draft may be replaced would be lost. */
    isInert: isGoingLive || state.isRestoring,
    /** What the user's role may not do, if that is why the form can only be read. */
    forbidden,
    /** Also until it is known, or what is typed meanwhile could be refused. */
    isReadOnly: forbidden !== undefined || isLoading,
    /** The key of why the summary cannot be opened now, if it cannot. */
    reason: reason === "unchanged" && isSwitchedInSummary ? undefined : reason,
    showRefusal,
    isPreparing,
    /** Opens the summary, if there is something to publish. */
    review,
    /** The same from the button of the form, also to switch a language only. */
    openSummary: () => void review(isSwitchedInSummary),
    /** The same to schedule the draft in place of what is scheduled. */
    openSchedule: () => void review(true, attempt ?? scheduled ?? undefined),
    isReviewing,
    setReviewing,
    times,
    publish,
    /** Whether only the time of what is scheduled is being changed. */
    isChangingTime,
    setChangingTime,
    /** What was scheduled last, for a screen reader. */
    scheduleNews,
    tellSchedule,
    /** What visitors need, such as the homepage and a menu, cannot go offline. */
    canEnd:
      !ALWAYS_LIVE.includes(definition.type) && !entry?.placements.length,
    isShowingChanges,
    setShowingChanges,
    guard,
    setTarget,
    step,
    lastStep,
    /** Its change is not the last one any more. */
    forgetStep: () => setLastStep(undefined),
  }
}

/** The types that cannot be unpublished. */
const ALWAYS_LIVE = [SETTINGS, MENU]

export type DraftEditor = ReturnType<typeof useDraftEditor>

/**
 * By path, the images that a save or a restore has warned about, where the draft
 * still has them.
 */
function missingImages({
  warnings,
  content,
  stored,
}: DraftState<Entry>): Record<string, ContentError> {
  return Object.fromEntries(
    warnings
      .filter(({ code }) => code === "unknown_image")
      .map((warning) => [ownPath(warning.path, stored), warning] as const)
      .filter(([path]) => isSame(partOf(content, path), partOf(stored, path)))
  )
}

/** Above the form: why the draft is not saved or not live, with links to the fields. */
export const EditorNotices = ({
  editor,
  elsewhere = [],
  languageName,
  onGoTo,
  onRestoreAgain,
}: {
  editor: DraftEditor
  /** What else has to be solved, whose field is not in sight. */
  elsewhere?: Problem[]
  /** Of a language by its code, also of one that the store does not have. */
  languageName: (code: string) => string
  onGoTo: (place: Place) => void
  onRestoreAgain: () => void
}) => {
  const { t } = useTranslation()
  const { store, state, blockTypes, problemList, isInert } = editor
  const problems = [...editor.problems, ...elsewhere]
  const { failure } = state
  const { reasonNotTo } = useContentPermissions()
  return (
    <>
      {editor.forbidden && (
        <Tip className="sfs-read-only">
          <TipTitle>{t("storefrontStudio.permissions.readOnly")}</TipTitle>{" "}
          {reasonNotTo(editor.forbidden)}
        </Tip>
      )}
      {/* The dialog says the same, and offers the same. */}
      {failure &&
        !(editor.isShowingChanges && failure.reason === "conflict") && (
          <FailureNotice
            state={state}
            failure={failure}
            onRetry={() => void store.save()}
            onPublishAgain={() => {
              // The button that was used is gone in a moment.
              document.getElementById(PUBLISH_BUTTON_ID)?.focus()
              // The draft can be another by now than the one that was seen.
              void editor.review(state.failed === "schedule")
            }}
            onRestoreAgain={onRestoreAgain}
            onCreateAgain={() => void store.createAgain()}
            onShowChanges={() => editor.setShowingChanges(true)}
          />
        )}
      {problems.length > 0 && (
        <ProblemList
          ref={problemList}
          problems={problems}
          blockTypes={blockTypes}
          content={state.content}
          languageName={languageName}
          inert={isInert}
          onGoTo={onGoTo}
        />
      )}
    </>
  )
}

/** What opens over the form, one question at a time. */
export const EditorDialogs = ({
  editor,
  languageName,
  onLoad,
  children,
}: {
  editor: DraftEditor
  languageName: (code: string) => string
  /** With the draft that someone else has saved. */
  onLoad: (newer: LoadedEntry) => void
  /** The others, such as the summary. */
  children: ReactNode
}) => {
  const { definition, blockTypes, state, guard, isShowingChanges } = editor
  return (
    <>
      {/* Whoever leaves is asked about that first. */}
      {isShowingChanges && !guard.isLeaving && (
        <ChangesDialog
          state={state}
          definition={definition}
          blockTypes={blockTypes}
          languageName={languageName}
          onLoad={(newer) => {
            onLoad(newer)
            editor.setShowingChanges(false)
          }}
          onClose={() => editor.setShowingChanges(false)}
        />
      )}
      {!isShowingChanges && !guard.isLeaving && children}
      {state.entry && editor.isChangingTime && !guard.isLeaving && (
        <ScheduleDrawer
          entry={state.entry}
          canEnd={editor.canEnd}
          onChanged={(entry) => editor.store.takeNews(entry)}
          onDone={editor.tellSchedule}
          onClose={() => editor.setChangingTime(false)}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            const button =
              document.getElementById(SCHEDULE_BUTTON_ID) ??
              document.getElementById(PUBLISH_BUTTON_ID)
            button?.focus()
          }}
        />
      )}
      <span aria-live="polite" className="sr-only">
        {editor.scheduleNews}
      </span>
      {guard.isAsking && (
        <LeavePrompt state={state} onStay={guard.stay} onLeave={guard.leave} />
      )}
    </>
  )
}

/** For a screen reader, in a live region: what the last undo or redo has changed. */
export const LastStep = ({
  editor: { lastStep, definition, blockTypes },
  languageName,
}: {
  editor: DraftEditor
  languageName: (code: string) => string
}) =>
  lastStep && (
    // Another one each time, or the same words would not be read again.
    <p key={lastStep.count}>
      <UndoneMessage
        {...lastStep}
        definition={definition}
        blockTypes={blockTypes}
        languageName={languageName}
      />
    </p>
  )

/**
 * Why the changes are not saved, or the draft is not published, or the version not
 * restored, with what can be done about it.
 */
const FailureNotice = ({
  state,
  failure,
  onRetry,
  onPublishAgain,
  onRestoreAgain,
  onCreateAgain,
  onShowChanges,
}: {
  state: DraftState<Entry>
  failure: NonNullable<DraftState<Entry>["failure"]>
  /** Saves, or finds out what came of a restore. */
  onRetry: () => void
  onPublishAgain: () => void
  onRestoreAgain: () => void
  onCreateAgain: () => void
  onShowChanges: () => void
}) => {
  const { t } = useTranslation()
  const failureText = useFailureText()
  const loginAddress = useHref("/login")
  const listAddress = useHref(listPath(use(EditedTypeContext)))
  const about = useTypeTexts()
  const { reason } = failure
  const { failed } = state
  const isUnsaved = failed === "save" || state.isBlocked

  return (
    <Notice role="alert">
      <div className="flex flex-col items-start gap-y-2">
        <p>
          {t(`storefrontStudio.editor.failed.${failed}`, about)}{" "}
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
              onClick={
                isUnsaved || failed === "maybe_restore"
                  ? onRetry
                  : failed === "restore"
                    ? onRestoreAgain
                    : onPublishAgain
              }
            >
              {t("storefrontStudio.list.tryAgain")}
            </FailureButton>
          )}
          {reason === "maybe_created" && (
            <>
              <NewTabButton address={listAddress}>
                {t("storefrontStudio.editor.openList", about)}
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

/** The key of why the draft cannot be published now, if it cannot. */
function reasonNotToPublish({
  entry,
  refused,
  progress,
  isRestoring,
  failure,
  failed,
  isBlocked,
}: DraftState<Entry>): string | undefined {
  if (isRestoring) {
    return progress === "restoring" ? "restoring" : "maybeRestored"
  }
  if (
    progress === "publishing" ||
    progress === "scheduling" ||
    progress === "saving"
  ) {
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
