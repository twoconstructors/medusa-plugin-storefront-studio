import { EyeSlash, Trash } from "@medusajs/icons"
import { useTranslation } from "react-i18next"
import { useContentPermissions } from "../lib/api/content-permissions"
import { recordTexts, type DescribedRecord } from "../lib/api/described-records"
import type { EntryInList } from "../lib/api/entries"
import { usePageTitle } from "../lib/texts/use-page-title"
import { MenuAction } from "./menu-action"
import { RowMenu } from "./row-menu"

/** The actions that ask something first. */
export type RecordDialog = "unpublish" | "delete"

/**
 * What can be done with an entry beside editing it, for a kind of record that has no
 * list of ours with such a menu.
 */
export const RecordActions = ({
  record: { kind, id, title },
  entry,
  onOpen,
}: {
  record: Pick<DescribedRecord, "kind" | "id" | "title">
  entry: EntryInList
  onOpen: (dialog: RecordDialog) => void
}) => {
  const { t } = useTranslation()
  const texts = recordTexts(kind)
  const { reasonNotTo } = useContentPermissions()
  const shownTitle = usePageTitle()(title)

  return (
    <RowMenu
      rowId={id}
      label={t(`${texts}.actions.label`, { title: shownTitle })}
    >
      {(afterwards) => (
        <>
          <MenuAction
            icon={<EyeSlash />}
            label={t(`${texts}.actions.unpublish`)}
            reason={
              reasonNotTo("update") ??
              (entry.live ? undefined : t(`${texts}.unpublish.notLive`))
            }
            onSelect={afterwards(() => onOpen("unpublish"))}
          />
          <MenuAction
            icon={<Trash />}
            label={t(`${texts}.actions.delete`)}
            isDangerous
            reason={reasonNotTo("delete")}
            onSelect={afterwards(() => onOpen("delete"))}
          />
        </>
      )}
    </RowMenu>
  )
}
