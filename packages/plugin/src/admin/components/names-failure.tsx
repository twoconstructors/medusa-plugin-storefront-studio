import { useEffect, useRef } from "react"
import { useTranslation } from "react-i18next"
import type { ReferenceNames } from "../lib/products"
import type { ReferenceKind } from "../lib/references"
import { useErrorText } from "../lib/use-error-text"
import { ActionButton } from "./action-button"

/** Below a field whose names could not be loaded. The choice itself is there. */
export const NamesFailure = ({
  kind,
  names: { error, isFetching, refetch },
  fieldId,
}: {
  kind: ReferenceKind
  names: ReferenceNames
  /** Gets the focus when the names are there, and this is gone. */
  fieldId: string
}) => {
  const { t } = useTranslation()
  const errorText = useErrorText()
  const isRetrying = useRef(false)
  useEffect(
    () => () => {
      if (isRetrying.current && document.activeElement === document.body) {
        document.getElementById(fieldId)?.focus()
      }
    },
    []
  )
  return (
    <div className="flex items-center gap-x-2">
      <span role="alert" className="sfs-hint text-ui-fg-muted">
        {t(`storefrontStudio.editor.${kind}.namesFailed`)} {errorText(error)}
      </span>
      <ActionButton
        variant="transparent"
        className="sfs-names-again"
        reason={undefined}
        isBusy={isFetching}
        onClick={() => {
          isRetrying.current = true
          void refetch()
        }}
      >
        {t("storefrontStudio.list.tryAgain")}
      </ActionButton>
    </div>
  )
}
