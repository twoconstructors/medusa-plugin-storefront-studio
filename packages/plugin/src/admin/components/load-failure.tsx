import { ExclamationCircle } from "@medusajs/icons"
import { Button, Text } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import type { TypeTexts } from "../lib/texts/type-texts"
import { isMissing } from "../lib/api/errors"
import { useErrorText } from "../lib/texts/use-error-text"

/**
 * In place of what an editor or a drawer was opened for, when it does not exist
 * or could not be loaded. `texts` is the key above `missing` and `error`.
 */
export const LoadFailure = ({
  texts,
  about = {},
  error,
  reason,
  isFetching,
  onRetry,
  onClose,
}: {
  texts: string
  /** Of these texts, where they are not about a page. */
  about?: TypeTexts
  error: unknown
  /** In place of the words of the error. */
  reason?: string
  isFetching: boolean
  onRetry: () => void
  /** Missing for a screen that is there whatever is stored, and only tries again. */
  onClose?: () => void
}) => {
  const { t } = useTranslation()
  const errorText = useErrorText()
  const isGone = onClose !== undefined && isMissing(error)

  return (
    <div
      role="alert"
      className="flex flex-1 flex-col items-center justify-center gap-y-4 px-6"
      style={{ textAlign: "center" }}
    >
      <div className="flex flex-col items-center gap-y-1">
        <ExclamationCircle className="text-ui-fg-subtle" />
        <Text size="small" leading="compact" weight="plus">
          {t(isGone ? `${texts}.missing.title` : `${texts}.error`, about)}
        </Text>
        <Text size="small" className="text-ui-fg-muted">
          {isGone ? t(`${texts}.missing.text`) : (reason ?? errorText(error))}
        </Text>
      </div>
      {isGone ? (
        <Button
          type="button"
          size="small"
          variant="secondary"
          onClick={onClose}
        >
          {t(`${texts}.missing.back`, about)}
        </Button>
      ) : (
        <Button
          type="button"
          size="small"
          variant="secondary"
          isLoading={isFetching}
          onClick={onRetry}
        >
          {t("storefrontStudio.list.tryAgain")}
        </Button>
      )}
    </div>
  )
}
