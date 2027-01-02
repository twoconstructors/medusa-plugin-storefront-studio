import { StatusBadge } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import type { ListedEntry } from "../lib/api/entries"
import { markOf, nextChangeOf, type EntryMark } from "../lib/schedule"
import { useEditedAt } from "../lib/texts/use-edited-at"

export const statusColors = {
  draft: "grey",
  published: "green",
  changed: "orange",
  scheduled: "blue",
  schedule_failed: "red",
} as const satisfies Record<EntryMark, string>

/**
 * Whether an entry is live, and whether its draft differs from that, or else that it
 * has a schedule.
 */
export const StatusMark = ({ mark }: { mark: EntryMark }) => {
  const { t } = useTranslation()
  return (
    <StatusBadge className="sfs-status" color={statusColors[mark]}>
      {t(`storefrontStudio.status.${mark}`)}
    </StatusBadge>
  )
}

/** The same in a list, with the time at which something happens by itself. */
export const EntryStatus = ({
  entry,
}: {
  entry: Pick<
    ListedEntry,
    "status" | "ends_at" | "end_refusal" | "scheduled"
  >
}) => {
  const { t } = useTranslation()
  const editedAt = useEditedAt()
  const next = nextChangeOf(entry)
  const mark = <StatusMark mark={markOf(entry)} />
  if (!next) {
    return mark
  }
  const time = editedAt(next.at)
  return (
    <div className="sfs-timed-status">
      {mark}
      <span className="sfs-hint text-ui-fg-muted">
        {next.refusal
          ? time
          : t(`storefrontStudio.schedule.line.${next.kind}`, { time })}
      </span>
    </div>
  )
}
