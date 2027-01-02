import { useEffect, useRef } from "react"
import { useTranslation } from "react-i18next"
import type { ReferenceNames } from "../lib/api/products"
import type { ReferenceKind } from "../lib/references"
import { useErrorText } from "../lib/texts/use-error-text"
import { ActionButton } from "./action-button"

/** Below a field whose names could not be loaded. The choice itself is there. */
export const NamesFailure = ({
  kind,
  ...props
}: {
  kind: ReferenceKind
  names: ReferenceNames
  fieldId: string
}) => {
  const { t } = useTranslation()
  return (
    <NamesAgain
      text={t(`storefrontStudio.editor.${kind}.namesFailed`)}
      {...props}
    />
  )
}

/** Says that names could not be loaded, with a button to try it again. */
export const NamesAgain = ({
  text,
  names: { error, isFetching, refetch },
  fieldId,
}: {
  text: string
  names: Pick<ReferenceNames, "error" | "isFetching"> & {
    refetch: () => Promise<unknown>
  }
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
    [fieldId]
  )
  return (
    <div className="flex items-center gap-x-2">
      <span role="alert" className="sfs-hint text-ui-fg-muted">
        {text} {errorText(error)}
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
