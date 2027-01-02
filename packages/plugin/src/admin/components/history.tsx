import { Button, Skeleton, StatusBadge } from "@medusajs/ui"
import { useEffect, useRef, useState, type ReactNode, type Ref } from "react"
import { useTranslation } from "react-i18next"
import { useVersions, type Entry, type VersionInList } from "../lib/api/entries"
import { useUserId } from "../lib/api/images"
import type { Schedule } from "../lib/schedule"
import { useVersionDate } from "../lib/texts/use-edited-at"
import { useErrorText } from "../lib/texts/use-error-text"
import { Notice } from "./notice"
import { StatusMark } from "./status-mark"

/** A version that is chosen, and what it has to be compared with. */
export type ChosenVersion = VersionInList & {
  /** The revision that the newest version was made from. */
  newestRevision: number
}

/** The draft, and below it every published version, to look at one and restore it. */
export const History = ({
  entry,
  chosen,
  onChoose,
  details,
}: {
  /** As it is stored. Missing for a new one, which has neither. */
  entry: Entry | undefined
  /** Missing while it is the draft. */
  chosen: ChosenVersion | undefined
  onChoose: (version: ChosenVersion | undefined) => void
  /** Of the version that is chosen, below it. Missing where a preview shows it. */
  details?: ReactNode
}) => {
  const { t } = useTranslation()
  return (
    <>
      <p className="sfs-hint text-ui-fg-muted">
        {t("storefrontStudio.editor.history.text")}
      </p>
      {entry ? (
        <Versions
          entry={entry}
          chosen={chosen}
          onChoose={onChoose}
          details={details}
        />
      ) : (
        <NoVersions />
      )}
    </>
  )
}

const NoVersions = () => {
  const { t } = useTranslation()
  return (
    <p className="txt-compact-small text-ui-fg-subtle">
      {t("storefrontStudio.editor.history.none")}
    </p>
  )
}

const Versions = ({
  entry,
  chosen,
  onChoose,
  details,
}: {
  entry: Entry
  chosen: ChosenVersion | undefined
  onChoose: (version: ChosenVersion | undefined) => void
  details: ReactNode
}) => {
  const { t } = useTranslation()
  const date = useVersionDate()
  const { data: userId, isPending: isUserUnknown } = useUserId()
  const query = useVersions(entry.id)
  const { data, refetch, isFetching, isFetchingNextPage } = query
  const { versions = [], isLive = false } = data ?? {}

  const known = useRef(entry)
  useEffect(() => {
    // It can be live since the list was loaded, with a version that is not in it.
    if (known.current !== entry) {
      known.current = entry
      void refetch()
    }
  }, [entry, refetch])

  /** How many there were when older ones were asked for last. */
  const [shown, setShown] = useState<number>()
  const isAwaited = useRef(false)
  const firstOlder = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (isAwaited.current && shown !== undefined && versions.length > shown) {
      // The button that was used is below them now, or gone.
      firstOlder.current?.focus()
      isAwaited.current = false
    }
  }, [versions.length, shown])
  const loadOlder = () => {
    setShown(versions.length)
    isAwaited.current = true
    void query.fetchNextPage()
  }

  const { saved_by: savedBy, saved_at } = entry.draft
  const edited = {
    name: savedBy?.name,
    date: date.inLine(new Date(saved_at)),
  }
  const failure = query.isError && (
    <LoadFailed
      text={t("storefrontStudio.editor.history.failed")}
      error={query.error}
      isLoading={isFetching}
      onRetry={query.isFetchNextPageError ? loadOlder : () => void refetch()}
    />
  )

  return (
    <>
      {!query.isFetchNextPageError && failure}
      <ul className="sfs-versions">
        <li>
          <Row
            title={t("storefrontStudio.editor.history.draft")}
            text={
              // Or it would say a name first, and then "you".
              isUserUnknown
                ? ""
                : t(
                    `storefrontStudio.editor.history.${
                      savedBy === null
                        ? "edited"
                        : savedBy.id === userId
                          ? "editedByYou"
                          : "editedBy"
                    }`,
                    edited
                  )
            }
            // Otherwise the header or the newest version says how it is.
            mark={entry.status === "changed" && <StatusMark mark="changed" />}
            isChosen={chosen === undefined}
            onClick={() => onChoose(undefined)}
          />
        </li>
        {entry.scheduled && (
          <li>
            <ScheduledRow schedule={entry.scheduled} />
          </li>
        )}
        {versions.map((version, index) => {
          const { number, published_at, published_by: by, starts_at } = version
          const name =
            by && by.id === userId
              ? t("storefrontStudio.editor.history.you")
              : by?.name
          return (
            <li key={number}>
              <Row
                ref={index === shown ? firstOlder : undefined}
                title={date.onItsOwn(new Date(published_at))}
                text={
                  // By itself, and nobody was there.
                  starts_at === null
                    ? name
                    : name === undefined
                      ? t("storefrontStudio.editor.history.bySchedule")
                      : t("storefrontStudio.editor.history.scheduledBy", { name })
                }
                mark={
                  index === 0 &&
                  isLive && (
                    <StatusBadge className="sfs-status" color="green">
                      {t("storefrontStudio.editor.history.live")}
                    </StatusBadge>
                  )
                }
                isChosen={number === chosen?.number}
                onClick={() =>
                  onChoose({ ...version, newestRevision: (versions[0] ?? version).revision })
                }
              />
              {number === chosen?.number && details}
            </li>
          )
        })}
      </ul>
      {query.isPending && (
        <div role="status" className="sfs-versions">
          <span className="sr-only">
            {t("storefrontStudio.editor.history.loading")}
          </span>
          <Skeleton className="sfs-version-skeleton" />
          <Skeleton className="sfs-version-skeleton" />
        </div>
      )}
      {data && versions.length === 0 && <NoVersions />}
      {query.isFetchNextPageError && failure}
      {query.hasNextPage && !query.isFetchNextPageError && (
        <Button
          type="button"
          size="small"
          variant="secondary"
          className="sfs-older-versions"
          isLoading={isFetchingNextPage}
          onClick={loadOlder}
        >
          {t("storefrontStudio.editor.history.older")}
        </Button>
      )}
    </>
  )
}

/** What goes live later. It cannot be looked at or restored: the draft is beside it. */
const ScheduledRow = ({ schedule }: { schedule: Schedule }) => {
  const { t } = useTranslation()
  const date = useVersionDate()
  const { data: userId } = useUserId()
  const by = schedule.scheduled_by
  const name =
    by && by.id === userId
      ? t("storefrontStudio.editor.history.you")
      : by?.name
  return (
    <div className="sfs-version-row sfs-version-scheduled">
      <span className="sfs-version-name">
        <span className="txt-compact-small-plus text-ui-fg-base">
          {date.onItsOwn(new Date(schedule.starts_at))}
        </span>
        {name !== undefined && (
          <span className="sfs-hint text-ui-fg-muted">{name}</span>
        )}
      </span>
      <StatusMark mark={schedule.refusal ? "schedule_failed" : "scheduled"} />
    </div>
  )
}

const Row = ({
  ref,
  title,
  text,
  mark,
  isChosen,
  onClick,
}: {
  ref?: Ref<HTMLButtonElement>
  title: string
  /** Missing when it is not known who it was. */
  text: string | undefined
  mark: ReactNode
  /** Whether the preview shows it, or what is below it. */
  isChosen: boolean
  onClick: () => void
}) => (
  <button
    ref={ref}
    type="button"
    aria-pressed={isChosen}
    className="sfs-version-row"
    onClick={onClick}
  >
    <span className="sfs-version-name">
      <span className="txt-compact-small-plus text-ui-fg-base">{title}</span>
      {text !== undefined && (
        <span className="sfs-hint text-ui-fg-muted">{text}</span>
      )}
    </span>
    {mark}
  </button>
)

export const LoadFailed = ({
  text,
  error,
  isLoading,
  onRetry,
}: {
  /** What could not be loaded. */
  text: string
  error: unknown
  isLoading: boolean
  onRetry: () => void
}) => {
  const { t } = useTranslation()
  const errorText = useErrorText()
  return (
    <Notice role="alert" className="sfs-versions-notice">
      <div className="flex flex-col items-start gap-y-2">
        <p>
          {text} {errorText(error)}
        </p>
        <Button
          type="button"
          size="small"
          variant="secondary"
          isLoading={isLoading}
          onClick={onRetry}
        >
          {t("storefrontStudio.list.tryAgain")}
        </Button>
      </div>
    </Notice>
  )
}
