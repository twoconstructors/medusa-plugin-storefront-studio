import { History as HistoryIcon } from "@medusajs/icons"
import { useTranslation } from "react-i18next"
import type { ChosenVersion } from "./history"
import { RestoreButton, useDayOf, type useRestore } from "./restore"

/** Above the preview of a published version: which one it is, and how to restore it. */
export const VersionBar = ({
  version,
  restore,
}: {
  version: ChosenVersion
  restore: ReturnType<typeof useRestore>
}) => {
  const { t } = useTranslation()
  const dayOf = useDayOf()
  return (
    <div className="sfs-version-bar border-b">
      <HistoryIcon aria-hidden className="shrink-0" />
      <p>
        {t("storefrontStudio.editor.history.viewing", { date: dayOf(version) })}
      </p>
      <RestoreButton restore={restore} version={version} variant="secondary" />
    </div>
  )
}
