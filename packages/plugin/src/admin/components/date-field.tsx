import { CalendarMini } from "@medusajs/icons"
import { clx, Input } from "@medusajs/ui"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { misfitOfKind } from "../lib/draft/misfits"
import { useShortDay } from "../lib/texts/use-edited-at"
import { ErrorHint, type ControlProps } from "./form-field"

/**
 * A day, chosen or typed. Only a whole one goes into the draft: while 2027 is typed,
 * a browser gives the years 2, 20 and 202, and nothing for the 31st of February or
 * a day without its month. Such a one stays here, and is pointed out when the field
 * is left.
 */
export const DateField = ({
  value,
  placeholder,
  onChange,
  ...control
}: ControlProps & {
  value: string
  /** What an empty one means. */
  placeholder: string
  onChange: (value: string, isTyped: boolean) => void
}) => {
  const { t } = useTranslation()
  const shortDay = useShortDay()
  const placeholderId = `${control.id}-empty`
  const [typed, setTyped] = useState<{ text: string; beside: string }>()
  const [isLeft, setIsLeft] = useState(false)
  // An undo changes the value below what was typed.
  const unfinished = typed?.beside === value ? typed.text : undefined
  const isWrong = isLeft && unfinished !== undefined
  const wrongId = `${control.id}-wrong`

  const take = (input: HTMLInputElement): void => {
    const isWhole =
      !input.validity.badInput &&
      misfitOfKind("date", input.value) === undefined
    setTyped(isWhole ? undefined : { text: input.value, beside: value })
    if (isWhole && input.value !== value) {
      onChange(input.value, true)
    }
  }
  const isEmpty = value === "" && unfinished === undefined
  return (
    <>
      <div
        className="sfs-date"
        data-shown={unfinished === undefined || undefined}
      >
        <Input
          {...control}
          {...(isWrong && { "aria-invalid": true })}
          aria-describedby={
            [
              control["aria-describedby"],
              isWrong && wrongId,
              isEmpty && placeholderId,
            ]
              .filter(Boolean)
              .join(" ") || undefined
          }
          type="date"
          className="sfs-input"
          autoComplete="off"
          // Without it, a browser takes years with six digits.
          max="9999-12-31"
          value={unfinished ?? value}
          onChange={({ target }) => {
            setIsLeft(false)
            take(target)
          }}
          onBlur={({ target }) => {
            // The browser's value is "" from the first part that is taken out to the
            // last, and so React hears nothing of a day that was never whole.
            take(target)
            setIsLeft(true)
          }}
        />
        {/* In words while nobody types. The browser has only digits. */}
        <span
          id={placeholderId}
          aria-hidden
          className={clx(
            "sfs-date-text txt-compact-small",
            isEmpty ? "text-ui-fg-muted" : "text-ui-fg-base"
          )}
        >
          {isEmpty ? placeholder : shortDay(value)}
        </span>
        <CalendarMini aria-hidden className="sfs-date-icon text-ui-fg-muted" />
      </div>
      {isWrong && (
        <ErrorHint id={wrongId}>
          {t("storefrontStudio.editor.unfinishedDate")}
        </ErrorHint>
      )}
    </>
  )
}
