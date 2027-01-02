import { Button, Drawer, Heading } from "@medusajs/ui"
import { useMutation } from "@tanstack/react-query"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { toDay } from "../lib/date-filter"
import {
  cancelSchedule,
  changeEnd,
  changeSchedule,
  loadEntry,
  type Entry,
} from "../lib/api/entries"
import { problemWithEnd, problemWithTimes } from "../lib/schedule"
import { useTypeTexts } from "../lib/texts/type-texts"
import { useScheduledAt } from "../lib/texts/use-edited-at"
import { useErrorText } from "../lib/texts/use-error-text"
import { useScheduleErrorText } from "../lib/texts/use-schedule-error-text"
import { ActionButton } from "./action-button"
import { Failure } from "./failure"
import { TimeField, ZoneHint } from "./schedule-times"
import { Tip } from "./tip"

const toDate = (time: string | null | undefined) =>
  time ? new Date(time) : null

/**
 * Changes when the scheduled version goes live and offline, and when what is live now
 * goes offline, if it does. The content stays as it was scheduled.
 */
export const ScheduleDrawer = ({
  entry,
  canEnd,
  onChanged,
  onDone,
  onClose,
  onCloseAutoFocus,
}: {
  entry: Entry
  /** Whether it can go offline by itself. */
  canEnd: boolean
  /** With the entry as it is now, also when the change was refused. */
  onChanged: (entry: Entry) => void
  /** With what to say of it. */
  onDone: (text: string) => void
  onClose: () => void
  onCloseAutoFocus: (event: Event) => void
}) => {
  const { t } = useTranslation()
  const about = useTypeTexts()
  const errorText = useErrorText()
  const at = useScheduledAt()
  // As it was opened, also when its time comes meanwhile.
  const [{ scheduled, ends_at, live }] = useState(entry)
  const text = (key: string, values = {}) =>
    t(`storefrontStudio.schedule.${key}`, { ...about, ...values })
  const [start, setStart] = useState(() => toDate(scheduled?.starts_at))
  const [end, setEnd] = useState(() => toDate(scheduled?.ends_at))
  /** Of what is live now, which has an end of its own. */
  const [liveEnd, setLiveEnd] = useState(() => toDate(ends_at))
  const isLiveEndChanged = !isSame(liveEnd, toDate(ends_at))
  const isScheduleChanged =
    scheduled !== null &&
    !(
      isSame(start, toDate(scheduled.starts_at)) &&
      isSame(end, toDate(scheduled.ends_at))
    )

  const change = useMutation({
    mutationFn: async (isRemoved: boolean) => {
      if (isRemoved) {
        onChanged(await cancelSchedule(entry.id))
        return
      }
      if (isLiveEndChanged) {
        onChanged(await changeEnd(entry.id, toTime(liveEnd)))
      }
      if (isScheduleChanged && start) {
        onChanged(
          await changeSchedule(entry.id, {
            starts_at: start.toISOString(),
            day: toDay(start),
            ...(canEnd && { ends_at: toTime(end) }),
          })
        )
      }
    },
    networkMode: "always",
    onSuccess: (_, isRemoved) => {
      if (isRemoved) {
        onDone(text("removed"))
      } else if (isScheduleChanged && start) {
        onDone(text("done", { time: at.withWeekday(start) }))
      } else if (isLiveEndChanged) {
        onDone(
          liveEnd
            ? text("endDone", { time: at.withWeekday(liveEnd) })
            : text("endRemoved")
        )
      }
      onClose()
    },
    onError: () => {
      // It can have gone live or offline just now.
      void loadEntry(entry.id).then(
        (loaded) => onChanged(loaded.entry),
        () => undefined
      )
    },
  })
  const { isPending, error } = change
  const reasons = useScheduleErrorText(error)
  const problem = isScheduleChanged ? problemWithTimes(start, end) : undefined
  const liveProblem = isLiveEndChanged ? problemWithEnd(liveEnd) : undefined
  const isUnchanged = !isScheduleChanged && !isLiveEndChanged
  const reason = isUnchanged
    ? text("problems.unchanged")
    : (problem ?? liveProblem) && text(`problems.${problem ?? liveProblem}`)

  return (
    <Drawer open onOpenChange={() => !isPending && onClose()}>
      <Drawer.Content
        className="sfs-side-drawer"
        aria-describedby={undefined}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <Drawer.Header>
          <Drawer.Title asChild>
            <Heading level="h2">{text("changeTime")}</Heading>
          </Drawer.Title>
        </Drawer.Header>
        <Drawer.Body className="sfs-drawer-body">
          {change.isError && (
            <Failure key={change.submittedAt}>
              {reasons ?? errorText(error)}
              {/* A time that has passed meanwhile is told at its field. */}
              {reasons && scheduled && !problem && ` ${text("asScheduled")}`}
            </Failure>
          )}
          {ends_at !== null && (
            <TimeField
              label={text(scheduled ? "liveEnds" : "goesOffline")}
              isOptional
              value={liveEnd}
              error={liveProblem && text(`problems.${liveProblem}`)}
              hint={text("leaveEmpty")}
              onChange={setLiveEnd}
            />
          )}
          {scheduled && (
            <TimeField
              label={text("goesLive")}
              value={start}
              error={
                problem === "startPassed"
                  ? text("problems.startPassed")
                  : undefined
              }
              onChange={setStart}
            />
          )}
          {scheduled && canEnd && (
            <TimeField
              label={text("goesOffline")}
              isOptional
              value={end}
              error={
                problem === "endFirst" ? text("problems.endFirst") : undefined
              }
              hint={text("leaveEmpty")}
              onChange={setEnd}
            />
          )}
          <ZoneHint date={start ?? liveEnd} />
          {scheduled && (
            <>
              <Tip>{text("onlyTime")}</Tip>
              <div className="sfs-remove-schedule border-t">
                <div className="sfs-change">
                  <span className="txt-compact-small-plus">
                    {text("remove.title")}
                  </span>
                  <span className="txt-compact-small text-ui-fg-subtle">
                    {text(live ? "remove.textLive" : "remove.text")}
                  </span>
                </div>
                <Button
                  type="button"
                  size="small"
                  variant="secondary"
                  className="sfs-remove-button shrink-0"
                  disabled={isPending}
                  onClick={() => change.mutate(true)}
                >
                  {text("remove.action")}
                </Button>
              </div>
            </>
          )}
        </Drawer.Body>
        <Drawer.Footer>
          <Button
            type="button"
            size="small"
            variant="secondary"
            disabled={isPending}
            onClick={onClose}
          >
            {t("storefrontStudio.dialog.cancel")}
          </Button>
          <ActionButton
            reason={isPending ? undefined : reason}
            isBusy={isPending}
            isLoading={isPending}
            onClick={() => change.mutate(false)}
          >
            {text("save")}
          </ActionButton>
        </Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  )
}

const isSame = (a: Date | null, b: Date | null) => a?.getTime() === b?.getTime()

const toTime = (date: Date | null) => date?.toISOString() ?? null
