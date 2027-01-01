import { Input } from "@medusajs/ui"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { misfitOfKind } from "../lib/misfits"
import { ErrorHint, type ControlProps } from "./form-field"

/**
 * A day, chosen or typed. Only a whole one goes into the draft: while 2027 is typed,
 * a browser gives the years 2, 20 and 202, and nothing for the 31st of February or
 * a day without its month. Such a one stays here, and is pointed out when the field
 * is left.
 */
export const DateField = ({
  value,
  onChange,
  ...control
}: ControlProps & {
  value: string
  onChange: (value: string, isTyped: boolean) => void
}) => {
  const { t } = useTranslation()
  const [typed, setTyped] = useState<{ text: string; beside: string }>()
  const [isLeft, setIsLeft] = useState(false)
  // An undo changes the value below what was typed.
  const unfinished = typed?.beside === value ? typed.text : undefined
  const isWrong = isLeft && unfinished !== undefined
  const wrongId = `${control.id}-wrong`

  const read = (input: HTMLInputElement): string | undefined => {
    const isWhole =
      !input.validity.badInput &&
      misfitOfKind("date", input.value) === undefined
    setTyped(isWhole ? undefined : { text: input.value, beside: value })
    return isWhole ? input.value : undefined
  }
  return (
    <>
      <Input
        {...control}
        {...(isWrong && { "aria-invalid": true })}
        aria-describedby={
          isWrong
            ? [control["aria-describedby"], wrongId].filter(Boolean).join(" ")
            : control["aria-describedby"]
        }
        type="date"
        className="sfs-input"
        autoComplete="off"
        // Without it, a browser takes years with six digits.
        max="9999-12-31"
        value={unfinished ?? value}
        onChange={({ target }) => {
          setIsLeft(false)
          const day = read(target)
          if (day !== undefined && day !== value) {
            onChange(day, true)
          }
        }}
        onBlur={({ target }) => {
          // React hears nothing of a day that was never whole.
          read(target)
          setIsLeft(true)
        }}
      />
      {isWrong && (
        <ErrorHint id={wrongId}>
          {t("storefrontStudio.editor.unfinishedDate")}
        </ErrorHint>
      )}
    </>
  )
}
