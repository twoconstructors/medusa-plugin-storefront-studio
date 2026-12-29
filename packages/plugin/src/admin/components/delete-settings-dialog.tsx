import { toast } from "@medusajs/ui"
import { useRef } from "react"
import { useTranslation } from "react-i18next"
import type { DraftStore } from "../lib/draft-store"
import type { Entry } from "../lib/entries"
import { deleteSettings, type SettingsSets } from "../lib/settings-sets"
import { ConfirmDialog } from "./confirm-dialog"
import { focusSettingsMenu } from "./settings-bar"

/** Asks before a sales channel's own settings are deleted, and says what it has then. */
export const DeleteSettingsDialog = ({
  known: { sets, isGone, textOf },
  entry,
  channelId,
  store,
  onDeleted,
  onClose,
}: {
  known: SettingsSets
  entry: Entry
  channelId: string
  /** Of the form that shows them. */
  store: Pick<DraftStore<never>, "giveUp" | "open" | "save">
  onDeleted: () => void
  onClose: () => void
}) => {
  const { t } = useTranslation()
  const name = textOf(channelId)
  const text = (key: string) =>
    t(`storefrontStudio.settings.sets.delete.${key}`, { name })
  const isDeleted = useRef(false)

  const hasDefault = sets.some(
    (set) => set.channelId === null && set.isLive
  )
  const outcome = isGone(channelId)
    ? "nobody"
    : entry.status === "draft"
      ? "neverLive"
      : hasDefault
        ? "atOnce"
        : "noDefault"

  return (
    <ConfirmDialog
      title={text("title")}
      description={
        <>
          <p>{text(outcome)}</p>
          <p>{text("forGood")}</p>
        </>
      }
      action={text("confirm")}
      isDangerous
      change={async () => {
        // Nothing is saved into what is being deleted.
        store.giveUp()
        try {
          await deleteSettings(entry)
        } catch (error) {
          store.open()
          void store.save()
          throw error
        }
      }}
      onDone={() => {
        isDeleted.current = true
        toast.success(text("done"))
      }}
      onClose={() => (isDeleted.current ? onDeleted() : onClose())}
      onCloseAutoFocus={(event) => {
        event.preventDefault()
        focusSettingsMenu()
      }}
    />
  )
}
