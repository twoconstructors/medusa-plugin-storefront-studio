import type { ContentError } from "../../definitions"

/** Why something did not go live, or offline, at its time. */
export type Refusal = {
  refused_at: string
  message: string
  errors: ContentError[]
}

/** What goes live later, as the draft was when it was scheduled. */
export type Schedule = {
  /** Of that draft. */
  revision: number
  starts_at: string
  ends_at: string | null
  scheduled_at: string
  /** `null` when it was no user, or one that is gone. */
  scheduled_by: { id: string; name: string } | null
  refusal: Refusal | null
}

/** What is sent to schedule something. */
export type ScheduledTimes = {
  starts_at: string
  /** `null` for never. Missing for what cannot go offline. */
  ends_at?: string | null
  /** The day of the start where the editor is, for a post without a date. */
  day: string
}

/** How far an entry is, and when that changes. */
type Scheduled = {
  status: "draft" | "published" | "changed"
  ends_at: string | null
  end_refusal: Refusal | null
  scheduled: Schedule | null
}

/** What a list shows of an entry, and is filtered by. */
export type EntryMark = Scheduled["status"] | "scheduled" | "schedule_failed"

/** As the server filters by it. */
export const markOf = ({
  status,
  end_refusal,
  scheduled,
}: Pick<Scheduled, "status" | "end_refusal" | "scheduled">): EntryMark =>
  scheduled?.refusal || end_refusal
    ? "schedule_failed"
    : scheduled
      ? "scheduled"
      : status

/** The next time at which something happens by itself, or has not happened. */
export type NextChange = {
  /** `change` is a new version of what is live already. */
  kind: "start" | "change" | "end"
  at: Date
  refusal: Refusal | null
}

/** What was refused comes first, because someone has to solve it. */
export function nextChangeOf({
  status,
  ends_at,
  end_refusal,
  scheduled,
}: Scheduled): NextChange | undefined {
  const start: NextChange | undefined = scheduled
    ? {
        kind: status === "draft" ? "start" : "change",
        at: new Date(scheduled.starts_at),
        refusal: scheduled.refusal,
      }
    : undefined
  const end: NextChange | undefined =
    ends_at !== null
      ? { kind: "end", at: new Date(ends_at), refusal: end_refusal }
      : undefined
  return end?.refusal && !start?.refusal ? end : (start ?? end)
}

/** The next time at which the server is to do something, in milliseconds. */
export function nextDueOf({
  ends_at,
  end_refusal,
  scheduled,
}: Omit<Scheduled, "status">): number | undefined {
  const times = [
    !end_refusal && ends_at,
    !scheduled?.refusal && scheduled?.starts_at,
  ].flatMap((time) => (time ? [Date.parse(time)] : []))
  return times.length > 0 ? Math.min(...times) : undefined
}

/** Whether the time is still to come. */
export const isToCome = (time: string | null | undefined): time is string =>
  time != null && Date.parse(time) > Date.now()

/** Why times cannot be used, as the key of a text. */
export function problemWithTimes(
  start: Date | null,
  end: Date | null
): "noStart" | "startPassed" | "endPassed" | "endFirst" | undefined {
  const now = Date.now()
  if (!start) {
    return "noStart"
  }
  if (start.getTime() <= now) {
    return "startPassed"
  }
  return end && end <= start ? "endFirst" : undefined
}

/** The same for an end alone, of what is live. */
export const problemWithEnd = (end: Date | null) =>
  end && end.getTime() <= Date.now() ? "endPassed" : undefined
