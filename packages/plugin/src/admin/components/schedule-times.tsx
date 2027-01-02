import { DatePicker, RadioGroup } from "@medusajs/ui"
import { useId, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { useTimeZone } from "../lib/texts/use-edited-at"
import { ErrorHint } from "./form-field"

export type When = "now" | "later"

/** Whether something happens at once, or by itself at a time that is chosen. */
export const WhenChoice = ({
  labelledBy,
  value,
  nowText,
  laterText,
  disabled,
  onChange,
}: {
  labelledBy: string
  value: When
  nowText: string
  laterText: string
  disabled?: boolean
  onChange: (when: When) => void
}) => {
  const { t } = useTranslation()
  return (
    <RadioGroup
      aria-labelledby={labelledBy}
      value={value}
      disabled={disabled}
      // Of the two options that are there.
      onValueChange={(when) => onChange(when as When)}
    >
      <RadioGroup.ChoiceBox
        className="sfs-choice"
        value={"now" satisfies When}
        label={t("storefrontStudio.schedule.now")}
        description={nowText}
      />
      <RadioGroup.ChoiceBox
        className="sfs-choice"
        value={"later" satisfies When}
        label={t("storefrontStudio.schedule.later")}
        description={laterText}
      />
    </RadioGroup>
  )
}

/** A day and a time of day, where the browser is. */
export const TimeField = ({
  label,
  isOptional = false,
  value,
  error,
  hint,
  onChange,
}: {
  label: string
  isOptional?: boolean
  value: Date | null
  /** What is wrong with it. */
  error?: string
  hint?: string
  onChange: (value: Date | null) => void
}) => {
  const { t } = useTranslation()
  const id = useId()
  return (
    <div className="sfs-time flex flex-col gap-y-2">
      <span className="txt-compact-small-plus">
        <span id={id}>{label}</span>
        {isOptional && (
          <span className="txt-compact-small text-ui-fg-muted">
            {" "}
            {t("storefrontStudio.editor.optional")}
          </span>
        )}
      </span>
      <DatePicker
        // The dialog that it is in lets nothing outside of it be used.
        modal
        aria-labelledby={id}
        aria-describedby={error && `${id}-error`}
        isInvalid={error !== undefined}
        granularity="minute"
        value={value}
        onChange={onChange}
      />
      {error !== undefined ? (
        <ErrorHint id={`${id}-error`}>{error}</ErrorHint>
      ) : (
        hint && <span className="sfs-hint text-ui-fg-muted">{hint}</span>
      )}
    </div>
  )
}

/** In which time zone the fields are, and what else to know of them. */
export const ZoneHint = ({
  date,
  children,
}: {
  /** One of the times, because of daylight saving time. */
  date: Date | null
  children?: ReactNode
}) => {
  const { t } = useTranslation()
  const zoneAt = useTimeZone()
  return (
    <span className="sfs-hint text-ui-fg-muted">
      {t("storefrontStudio.schedule.zone", { zone: zoneAt(date ?? new Date()) })}
      {children && <> {children}</>}
    </span>
  )
}
