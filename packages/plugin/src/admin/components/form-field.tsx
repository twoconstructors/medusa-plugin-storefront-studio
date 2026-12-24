import { ExclamationCircleSolid } from "@medusajs/icons"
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

/** What a field can be changed with, and so what gets the focus. */
export const CONTROL =
  "input, textarea, [role=switch], [role=textbox], [role=radio][aria-checked=true]"

/** Moves the focus to a field in the editor, by its `data-path`. */
export function focusField(path: string): void {
  const field = document.querySelector(`.sfs-editor [data-path="${path}"]`)
  field?.querySelector<HTMLElement>(CONTROL)?.focus()
  field?.scrollIntoView({ block: "nearest" })
}

/** A control with its label, and below it why its value was refused. */
export const FormField = ({
  label,
  path,
  error,
  warning,
  isInline = false,
  children,
}: {
  label: string
  /** As `DraftStore` has it, for a link that leads here. */
  path?: string
  error: ContentError | undefined
  /** What is saved, but cannot be published. An error comes before it. */
  warning?: ContentError
  /** With the label beside the control, such as for a switch. */
  isInline?: boolean
  children: (control: ControlProps) => ReactNode
}) => {
  const errorText = useContentErrorText()
  const id = useId()
  const hintId = `${id}-hint`

  const control = children({
    id,
    ...(error && { "aria-invalid": true }),
    ...((error ?? warning) && { "aria-describedby": hintId }),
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
    <div className="flex flex-col gap-y-2" data-path={path}>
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
      {error ? (
        <Hint id={hintId} variant="error">
          {errorText(error)}
        </Hint>
      ) : (
        warning && (
          <Hint id={hintId} className="flex items-center gap-x-2">
            <ExclamationCircleSolid className="shrink-0 text-ui-tag-orange-icon" />
            {errorText(warning)}
          </Hint>
        )
      )}
    </div>
  )
}
