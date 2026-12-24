import { Hint, Label } from "@medusajs/ui"
import { useId, type ReactNode } from "react"
import type { ContentError } from "../../definitions"
import { useContentErrorText } from "../lib/use-error-text"

/** What ties a control to its label and its error. */
type ControlProps = {
  id: string
  "aria-invalid"?: true
  "aria-describedby"?: string
}

/** A control with its label, and below it why its value was refused. */
export const FormField = ({
  label,
  error,
  isInline = false,
  children,
}: {
  label: string
  error: ContentError | undefined
  /** With the label beside the control, such as for a switch. */
  isInline?: boolean
  children: (control: ControlProps) => ReactNode
}) => {
  const errorText = useContentErrorText()
  const id = useId()
  const errorId = `${id}-error`

  const control = children({
    id,
    ...(error && { "aria-invalid": true, "aria-describedby": errorId }),
  })
  const labelElement = (
    <Label
      htmlFor={id}
      size="small"
      weight="plus"
      // The browser does so by itself, but not for a text with formatting.
      onClick={() => document.getElementById(id)?.focus()}
    >
      {label}
    </Label>
  )
  return (
    <div className="flex flex-col gap-y-2">
      {isInline ? (
        <div className="flex items-center gap-x-3">
          {control}
          {labelElement}
        </div>
      ) : (
        <>
          {labelElement}
          {control}
        </>
      )}
      {error && (
        <Hint id={errorId} variant="error">
          {errorText(error)}
        </Hint>
      )}
    </div>
  )
}
