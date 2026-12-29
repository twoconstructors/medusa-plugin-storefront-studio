import { History as HistoryIcon } from "@medusajs/icons"
import { useTranslation } from "react-i18next"
import { DRAFT_FORM, useTextContext } from "../lib/edited-type"
import { ActionButton } from "./action-button"
import { AskPrompt } from "./ask-prompt"

const RESTORE_BUTTON_ID = "sfs-restore"

/** Above the preview of a published version: which one it is, and how to restore it. */
export const VersionBar = ({
  date,
  reason,
  isBusy,
  onRestore,
}: {
  /** Of the version, for a sentence. */
  date: string
  /** Why it cannot be restored now, if it cannot. */
  reason: string | undefined
  /** Whether it was used, and is not done yet. */
  isBusy: boolean
  onRestore: () => void
}) => {
  const { t } = useTranslation()
  return (
    <div className="sfs-version-bar border-b">
      <HistoryIcon aria-hidden className="shrink-0" />
      <p>{t("storefrontStudio.editor.history.viewing", { date })}</p>
      <ActionButton
        id={RESTORE_BUTTON_ID}
        variant="secondary"
        reason={reason}
        isBusy={isBusy}
        onClick={onRestore}
      >
        {t("storefrontStudio.editor.history.restore")}
      </ActionButton>
    </div>
  )
}

/** Before the changes of a draft are lost that are not published. */
export const RestorePrompt = ({
  date,
  onCancel,
  onConfirm,
}: {
  date: string
  onCancel: () => void
  onConfirm: () => void
}) => {
  const { t } = useTranslation()
  const context = useTextContext()
  return (
    <AskPrompt
      title={t("storefrontStudio.editor.history.confirm.title")}
      text={
        <>
          <p>{t("storefrontStudio.editor.history.confirm.text", { date })}</p>
          <p>{t("storefrontStudio.editor.history.confirm.live", { context })}</p>
        </>
      }
      cancel={t("storefrontStudio.dialog.cancel")}
      action={t("storefrontStudio.editor.history.confirm.action")}
      isDangerous={false}
      // While a failed restore is tried again, there can be no such button.
      focusAfter={() =>
        document.getElementById(RESTORE_BUTTON_ID) ??
        document.querySelector<HTMLElement>(DRAFT_FORM)
      }
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  )
}
