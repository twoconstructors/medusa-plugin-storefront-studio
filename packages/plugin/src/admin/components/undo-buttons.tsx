import { ArrowUturnLeft } from "@medusajs/icons"
import { useTranslation } from "react-i18next"
import type { DefinitionDescription } from "../../definitions"
import { changesOf, withoutAddedParts } from "../lib/draft/changes"
import type { Undone } from "../lib/draft/draft-store"
import { useNamedChanges } from "../lib/texts/use-named-changes"
import { BarButton } from "./preview"

export type UndoKind = "undo" | "redo"

const KEYS: Record<UndoKind, string> = {
  undo: "Control+Z Meta+Z",
  redo: "Control+Shift+Z Meta+Shift+Z Control+Y",
}

/** Above the preview, for all that is changed in the form. */
export const UndoButtons = ({
  canUndo,
  canRedo,
  reason,
  onStep,
}: {
  canUndo: boolean
  canRedo: boolean
  /** Why neither can be used now, whatever there is to undo. */
  reason: string | undefined
  onStep: (kind: UndoKind) => void
}) => {
  const { t } = useTranslation()
  const reasonNot = (isPossible: boolean, nothing: string) =>
    reason ??
    (isPossible ? undefined : t(`storefrontStudio.editor.undo.${nothing}`))
  return (
    <div className="sfs-preview-buttons">
      <BarButton
        label={t("storefrontStudio.editor.undo.undo")}
        reason={reasonNot(canUndo, "nothingToUndo")}
        aria-keyshortcuts={KEYS.undo}
        onClick={() => onStep("undo")}
      >
        <ArrowUturnLeft />
      </BarButton>
      <BarButton
        label={t("storefrontStudio.editor.undo.redo")}
        reason={reasonNot(canRedo, "nothingToRedo")}
        aria-keyshortcuts={KEYS.redo}
        onClick={() => onStep("redo")}
      >
        <ArrowUturnLeft className="sfs-redo-icon" />
      </BarButton>
    </div>
  )
}

/** For a screen reader: what an undo or a redo has changed. */
export const UndoneMessage = ({
  kind,
  undone: { before, after },
  definition,
  blockTypes,
  languageName,
}: {
  kind: UndoKind
  undone: Undone
  definition: DefinitionDescription
  blockTypes: DefinitionDescription[]
  languageName: (code: string) => string
}) => {
  const { t } = useTranslation()
  const contents = { content: after, stored: before }
  const changes = useNamedChanges(
    withoutAddedParts(changesOf(contents, definition, blockTypes)),
    contents,
    blockTypes,
    languageName
  )
  return t(`storefrontStudio.editor.undo.${kind === "undo" ? "undone" : "redone"}`, {
    changes: changes
      // The text itself has the focus, and can be long.
      .map(({ label, text, note }) => (text ? label : `${label}: ${note}`))
      .join("; "),
  })
}
