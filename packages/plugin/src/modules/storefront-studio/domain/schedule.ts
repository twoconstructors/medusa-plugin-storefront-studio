import { MedusaError } from "@medusajs/framework/utils"
import type {
  ContentError,
  DraftContent,
  StoredContent,
} from "../../../definitions"
import type { VersionRow } from "./entries"

/** Why something could not go live, or offline, at its time. */
export type Refusal = {
  refused_at: string
  /** Such as `invalid_content`. `null` for an error without one. */
  code: string | null
  message: string
  /** What is wrong with the content, as in the answer to a refused publish. */
  errors: ContentError[]
}

/** The version of an entry that is to go live. */
export type Schedule = {
  id: string
  /** The draft's revision that was scheduled. */
  revision: number
  starts_at: string
  /** When it goes offline again. */
  ends_at: string | null
  scheduled_at: string
  /** A user's id. `null` when an API key or other code scheduled it. */
  scheduled_by: string | null
  /** `null` while it waits for its time. */
  refusal: Refusal | null
}

/** A scheduled version whole, so that it can be put back with its id. */
export type ScheduledRow = Pick<
  VersionRow,
  | "id"
  | "revision"
  | "content"
  | "starts_on"
  | "refusal"
  | "created_by"
> & {
  starts_at: Date | string | null
  ends_at: Date | string | null
  created_at: Date | string
}

/** What a change of a schedule did, so that it can be undone. */
export type PreviousSchedule = {
  entry_id: string
  /** The last version in the history then. A publish since keeps its own state. */
  published_id: string | null
  /** The scheduled version that the change left, if any. */
  left_id: string | null
  /** The one that it took away. */
  scheduled: ScheduledRow | null
}

/** What a change of the end of a live entry replaced. */
export type PreviousEnd = {
  entry_id: string
  version_id: string
  ends_at: Date | string | null
  refusal: Refusal | null
  changed_to: Date | string | null
}

export type ScheduleEntryInput = {
  id: string
  /** The content to go live, which must have been checked, and its revision. */
  content: DraftContent
  revision: number
  /**
   * The scheduled version that the content is from. Without it, it is the draft's.
   */
  scheduled_id: string | null
  starts_at: Date | string
  starts_on: string | null
  ends_at: Date | string | null
  user_id: string | null
}

/** What has to go live, or offline, now. */
export type Due = {
  entry_id: string
  version_id: string
  revision: number
  /** The time that it was to happen. */
  due_at: string
  starts_on: string | null
  created_by: string | null
}

/**
 * The problems of the times that someone chose. `starts_at` is left out for what is
 * live already, or goes live now.
 */
export function checkTimes(
  times: { starts_at?: Date | string; ends_at?: Date | string | null },
  now: Date = new Date()
): ContentError[] {
  const errors: ContentError[] = []
  for (const path of ["starts_at", "ends_at"] as const) {
    const time = times[path]
    if (time === undefined || time === null) {
      continue
    }
    const value = new Date(time).getTime()
    if (Number.isNaN(value)) {
      errors.push({
        path,
        code: "invalid_type",
        message: 'This must be a time such as "2027-01-31T09:00:00Z".',
      })
    } else if (value <= now.getTime()) {
      errors.push({
        path,
        code: "not_in_future",
        message: "This time has passed already.",
      })
    }
  }
  const { starts_at, ends_at } = times
  if (
    errors.length === 0 &&
    starts_at &&
    ends_at &&
    new Date(ends_at) <= new Date(starts_at)
  ) {
    errors.push({
      path: "ends_at",
      code: "ends_before_start",
      message: "The end must be after the start.",
    })
  }
  return errors
}

export const toDate = (time: Date | string | null): Date | null =>
  time === null ? null : new Date(time)

export const toTimeText = (
  time: Date | string | null | undefined
): string | null => (time ? new Date(time).toISOString() : null)

export function toSchedule(
  row: Pick<
    ScheduledRow,
    | "id"
    | "revision"
    | "starts_at"
    | "ends_at"
    | "refusal"
    | "created_at"
    | "created_by"
  >
): Schedule {
  return {
    id: row.id,
    revision: row.revision,
    // Only other versions have none.
    starts_at: toTimeText(row.starts_at) ?? "",
    ends_at: toTimeText(row.ends_at),
    scheduled_at: new Date(row.created_at).toISOString(),
    scheduled_by: row.created_by,
    refusal: row.refusal ?? null,
  }
}

/** A copy, because deleting the version can change the row that was found. */
export function toScheduledRow(row: VersionRow): ScheduledRow {
  return {
    id: row.id,
    revision: row.revision,
    content: row.content as StoredContent,
    starts_at: row.starts_at,
    starts_on: row.starts_on,
    ends_at: row.ends_at,
    refusal: row.refusal,
    created_by: row.created_by,
    created_at: row.created_at,
  }
}

export const nothingScheduled = (id: string): MedusaError =>
  new MedusaError(
    MedusaError.Types.NOT_FOUND,
    `Nothing is scheduled for the entry "${id}".`
  )
