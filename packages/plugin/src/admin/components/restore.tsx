import { useEffect, useEffectEvent, useState } from "react"
import { useTranslation } from "react-i18next"
import { DRAFT_FORM } from "../lib/draft/edited-type"
import type { Entry } from "../lib/api/entries"
import { useVersionDate } from "../lib/texts/use-edited-at"
import { ActionButton } from "./action-button"
import { AskPrompt } from "./ask-prompt"
import type { DraftEditor } from "./draft-editor"
import type { ChosenVersion } from "./history"
import { useTypeTexts } from "../lib/texts/type-texts"

const RESTORE_BUTTON_ID = "sfs-restore"

/**
 * Puts a published version in the place of the draft, wherever the form shows its
 * history. It saves first, and asks when that would lose changes that are not
 * published. `RestoreButton`, `RestoreQuestion` and `RestoredMessage` show its parts.
 */
export function useRestore(
  editor: DraftEditor,
  {
    onBegin,
    onRestored,
  }: {
    /** When all is saved and nothing has to be asked any more. */
    onBegin?: () => void
    /** When the version is the draft. The button that was used can be gone then. */
    onRestored: () => void
  }
) {
  const { t } = useTranslation()
  const about = useTypeTexts()
  const { store, state, reason } = editor
  /** The version that was last asked for, also when another one is shown since. */
  const [version, setVersion] = useState<ChosenVersion>()
  /** The version that last became the draft, also when another one is asked for since. */
  const [restored, setRestored] = useState<ChosenVersion>()
  const [isSaving, setSaving] = useState(false)
  const [isAsking, setAsking] = useState(false)

  const begin = ({ number }: ChosenVersion) => {
    onBegin?.()
    void store.restore(number)
  }
  const restore = async (version: ChosenVersion) => {
    setVersion(version)
    setSaving(true)
    const isReady = await store.settle()
    setSaving(false)
    const { entry } = store.getState()
    if (!isReady || !entry) {
      editor.showRefusal()
    } else if (hasUnpublished(entry, version)) {
      setAsking(true)
    } else {
      begin(version)
    }
  }
  const finish = useEffectEvent((number: number) => {
    setRestored(number === version?.number ? version : undefined)
    editor.forgetStep()
    onRestored()
  })
  useEffect(() => {
    if (state.restored) {
      // The store is outside of React, and `onRestored` moves the focus.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      finish(state.restored.number)
    }
  }, [state.restored])

  /** What stops a publish stops a restore too, but for what there is to publish. */
  let whyNot: string | undefined
  if (reason !== undefined && reason !== "unchanged") {
    whyNot = t(`storefrontStudio.editor.publish.reasons.${reason}`)
  } else if (state.progress === "scheduling") {
    whyNot = t("storefrontStudio.editor.undo.scheduling")
  } else if (state.progress === "publishing") {
    whyNot = t("storefrontStudio.editor.undo.publishing", about)
  }
  const isRestoring = state.progress === "restoring"

  return {
    version,
    restored,
    restore,
    /** After one that has failed. */
    restoreAgain: () => version && void restore(version),
    /** Why none can be restored now. While one is, the button is only busy. */
    reason: isRestoring ? undefined : whyNot,
    isBusy: isSaving || isRestoring,
    isAsking,
    cancel: () => setAsking(false),
    confirm: () => {
      setAsking(false)
      if (version) {
        begin(version)
      }
    },
  }
}

type Restore = ReturnType<typeof useRestore>

/**
 * Whether the stored draft has changes that are not published. One that was restored
 * counts as such until it is published, even if nothing was changed since.
 */
const hasUnpublished = (
  { status, draft }: Entry,
  { newestRevision }: ChosenVersion
): boolean =>
  // An entry that is offline has only this to tell it by.
  status === "draft"
    ? draft.revision !== newestRevision
    : status === "changed"

/** The day of a version, for a sentence. */
export const useDayOf = () => {
  const date = useVersionDate()
  return ({ published_at }: ChosenVersion): string =>
    date.dayInLine(new Date(published_at))
}

export const RestoreButton = ({
  restore: { restore, reason, isBusy },
  version,
  variant,
}: {
  restore: Restore
  version: ChosenVersion
  variant?: "primary" | "secondary"
}) => {
  const { t } = useTranslation()
  return (
    <ActionButton
      id={RESTORE_BUTTON_ID}
      variant={variant}
      reason={reason}
      isBusy={isBusy}
      onClick={() => void restore(version)}
    >
      {t("storefrontStudio.editor.history.restore")}
    </ActionButton>
  )
}

/** Before the changes of a draft are lost that are not published. */
export const RestoreQuestion = ({
  restore: { version, isAsking, cancel, confirm },
}: {
  restore: Restore
}) => {
  const { t } = useTranslation()
  const about = useTypeTexts()
  const dayOf = useDayOf()
  if (!isAsking || !version) {
    return null
  }
  const date = dayOf(version)
  return (
    <AskPrompt
      title={t("storefrontStudio.editor.history.confirm.title")}
      text={
        <>
          <p>{t("storefrontStudio.editor.history.confirm.text", { date })}</p>
          <p>{t("storefrontStudio.editor.history.confirm.live", about)}</p>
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
      onCancel={cancel}
      onConfirm={confirm}
    />
  )
}

/** For a screen reader, in a live region. An undo since then has the last word. */
export const RestoredMessage = ({
  editor: { lastStep },
  restore: { restored },
}: {
  editor: DraftEditor
  restore: Restore
}) => {
  const { t } = useTranslation()
  const dayOf = useDayOf()
  return (
    !lastStep &&
    restored && (
      <p>
        {t("storefrontStudio.editor.history.restored", { date: dayOf(restored) })}
      </p>
    )
  )
}
