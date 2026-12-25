import { StatusBadge } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import type { ListedEntry } from "../lib/entries"

export const statusColors = {
  draft: "grey",
  published: "green",
  changed: "orange",
} as const

/** Whether an entry is live, and whether its draft differs from that. */
export const StatusMark = ({ status }: { status: ListedEntry["status"] }) => {
  const { t } = useTranslation()
  return (
    <StatusBadge className="sfs-status" color={statusColors[status]}>
      {t(`storefrontStudio.status.${status}`)}
    </StatusBadge>
  )
}
