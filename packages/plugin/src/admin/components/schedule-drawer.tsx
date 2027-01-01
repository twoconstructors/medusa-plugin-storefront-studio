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
} from "../lib/entries"
import { problemWithEnd, problemWithTimes } from "../lib/schedule"
import { useTypeTexts } from "../lib/type-texts"
import { useScheduledAt } from "../lib/use-edited-at"
import { useErrorText } from "../lib/use-error-text"
import { ActionButton } from "./action-button"
import { Failure } from "./failure"
import { TimeField, ZoneHint } from "./schedule-times"
import { Tip } from "./tip"

const toDate = (time: string | null | undefined) =>
  time ? new Date(time) : null

/**
 * Changes when the scheduled version goes live and offline, or else when what is live
 * goes offline. The content stays as it was scheduled.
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
  // What it was opened for, also when that is gone a moment before it closes.
  const [{ scheduled, ends_at }] = useState(entry)
  const text = (key: string, values = {}) =>
    t(`storefrontStudio.schedule.${key}`, { ...about, ...values })
  const [start, setStart] = useState(() => toDate(scheduled?.starts_at))
  const [end, setEnd] = useState(() =>
    toDate(scheduled ? scheduled.ends_at : ends_at)
  )

  const change = useMutation({
    mutationFn: (isRemoved: boolean) =>
      !scheduled
        ? changeEnd(entry.id, isRemoved ? null : toTime(end))
        : isRemoved
          ? cancelSchedule(entry.id)
          : changeSchedule(entry.id, {
              starts_at: toTime(start) ?? "",
              day: toDay(start ?? new Date()),
              ...(canEnd && { ends_at: toTime(end) }),
            }),
    networkMode: "always",
    onSuccess: (entry, isRemoved) => {
      onChanged(entry)
      onDone(
        text(
          isRemoved || (!scheduled && !end)
            ? "removed"
            : scheduled
              ? "done"
              : "endDone",
          { time: at.withWeekday((scheduled ? start : end) ?? new Date()) }
        )
      )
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
  const { isPending } = change
  const problem = scheduled ? problemWithTimes(start, end) : problemWithEnd(end)
  const reason = problem && text(`problems.${problem}`)
  const isOfEnd = problem === "endFirst" || problem === "endPassed"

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
            <Failure key={change.submittedAt}>{errorText(change.error)}</Failure>
          )}
          {scheduled && (
            <TimeField
              label={text("goesLive")}
              value={start}
              error={problem === "startPassed" ? reason : undefined}
              onChange={setStart}
            />
          )}
          {canEnd && (
            <TimeField
              label={text("goesOffline")}
              isOptional
              value={end}
              error={isOfEnd ? reason : undefined}
              hint={text("leaveEmpty")}
              onChange={setEnd}
            />
          )}
          <ZoneHint date={start ?? end} />
          {scheduled && (
            <>
              <Tip>
                {text("onlyTime", {
                  time: at.inLine(new Date(scheduled.scheduled_at)),
                })}
              </Tip>
              <div className="sfs-remove-schedule border-t">
                <div className="sfs-change">
                  <span className="txt-compact-small-plus">
                    {text("remove.title")}
                  </span>
                  <span className="txt-compact-small text-ui-fg-subtle">
                    {text(entry.live ? "remove.textLive" : "remove.text")}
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

const toTime = (date: Date | null) => date?.toISOString() ?? null
