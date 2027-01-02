import { ExclamationCircle } from "@medusajs/icons"
import { Label } from "@medusajs/ui"
import { useId, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import type { ContentError, FieldKind } from "../../definitions"
import { localeOf } from "../lib/draft/draft-parts"
import { DRAFT_DRAWER, DRAFT_FORM } from "../lib/draft/edited-type"
import { useTypeTexts } from "../lib/texts/type-texts"
import { useContentErrorText } from "../lib/texts/use-content-error-text"

import { Tip, TipTitle } from "./tip"

/** What ties a control to its label and to what is below it. */
export type ControlProps = {
  id: string
  "aria-invalid"?: true
  "data-warning"?: true
  "aria-describedby"?: string
}

/**
 * What a field can be changed with, and so what gets the focus. `data-control`
 * is on the button that does so, where a field has several.
 */
export const CONTROL =
  "input, textarea, [role=switch], [role=textbox], [role=combobox], [role=radio][aria-checked=true], [data-control]"

/** The kinds of a field whose control is a button that opens something. */
const WITH_BUTTON: readonly FieldKind[] = [
  "image",
  "select",
  "products",
  "collection",
  "entries",
]

const fieldAt = (path: string) =>
  document.querySelector(
    // The path of a product has its id, which can have any characters.
    `:is(${DRAFT_FORM}, ${DRAFT_DRAWER}) [data-path="${CSS.escape(path)}"]`
  )

/**
 * What a field in the editor is changed with, by its `data-path`, or its first
 * button when it has only those. A handle to drag with solves no problem.
 */
export function controlAt(path: string): HTMLElement | null {
  const field = fieldAt(path)
  for (const control of [
    CONTROL,
    // Of a choice whose option is gone, none is chosen.
    "[role=radio]",
    // Not those of what it has and cannot show: that is to be replaced.
    "button:not(.sfs-kept button, .sfs-handle)",
  ]) {
    const found = field?.querySelector<HTMLElement>(control)
    if (found) {
      return found
    }
  }
  return null
}

/** Moves the focus to a field in the editor. Tells whether there is one. */
export function focusField(path: string): boolean {
  const control = controlAt(path)
  control?.focus()
  fieldAt(path)?.scrollIntoView({ block: "nearest" })
  return control !== null
}

/** Moves the focus to what is no field, and shows it. */
export function focusOn(element: HTMLElement | null | undefined): void {
  element?.focus()
  element?.scrollIntoView({ block: "nearest" })
}

/**
 * Moves the focus to a field that an undo has changed. When the form does not have it,
 * the focus goes to `instead`, or back to where it was.
 */
export function focusUndone(path: string, instead?: HTMLElement | null): void {
  const { activeElement } = document
  const focused = activeElement instanceof HTMLElement ? activeElement : null
  if (localeOf(path) !== undefined) {
    // A translation goes by how it was when it got the focus.
    focused?.blur()
  }
  if (!focusField(path)) {
    focusOn(instead ?? focused)
  }
}

/** A control with its label, and below it a hint, or why its value is refused. */
export const FormField = ({
  label,
  name = label,
  kind,
  path,
  error: problem,
  warning,
  hint,
  isOptional = false,
  isLabelHidden = false,
  isInline = false,
  mark,
  original,
  kept,
  action,
  children,
}: {
  label: string
  /** In the text of an error, where the label says more, such as whose field it is. */
  name?: string
  /** For the text of an error. */
  kind?: FieldKind
  /** As `DraftStore` has it, for a link that leads here. */
  path?: string
  error: ContentError | string | undefined
  /** What to know before it is saved all the same. Gives way to an error. */
  warning?: ReactNode
  /** Gives way to both. */
  hint?: string
  /** Whether it can stay empty in a page that is published. */
  isOptional?: boolean
  /** When a heading above says the same. A screen reader still has it. */
  isLabelHidden?: boolean
  /** With the label beside the control, such as for a switch. */
  isInline?: boolean
  /** For a translation: how it is, beside the label. */
  mark?: ReactNode
  /** For a translation: what it translates, above the control. */
  original?: ReactNode
  /** What it has and the control cannot show, above the control. */
  kept?: ReactNode
  /** A button below all of it. */
  action?: ReactNode
  children: (control: ControlProps) => ReactNode
}) => {
  const { t } = useTranslation()
  const error = typeof problem === "string" ? undefined : problem
  const errorText = useContentErrorText([error])
  const about = useTypeTexts()
  const id = useId()
  const hintId = `${id}-hint`
  const markId = `${id}-mark`
  const originalId = `${id}-original`
  const describedBy = [
    mark && markId,
    original && originalId,
    (problem || warning || hint) && hintId,
  ]
    .filter(Boolean)
    .join(" ")

  /** It can be published all the same. */
  const isWarning =
    error?.code === "hidden_address" || (!problem && Boolean(warning))
  const control = children({
    id,
    ...(isWarning && { "data-warning": true }),
    ...(problem && !isWarning && { "aria-invalid": true }),
    ...(describedBy && { "aria-describedby": describedBy }),
  })
  const labelElement = (
    <Label
      // The browser would click on a button, and so open the library or the list.
      htmlFor={kind && WITH_BUTTON.includes(kind) ? undefined : id}
      size="small"
      weight="plus"
      className={isLabelHidden ? "sr-only" : undefined}
      // The browser does so by itself, but not for a text with formatting.
      onClick={(event) => {
        if (kind === "link") {
          // It is a button when something is chosen, and typed into otherwise.
          event.preventDefault()
        }
        document.getElementById(id)?.focus()
      }}
    >
      {label}
      {isOptional && (
        <span className="font-normal text-ui-fg-muted">
          {" "}
          {t("storefrontStudio.editor.optional")}
        </span>
      )}
    </Label>
  )
  return (
    <div className="sfs-field flex flex-col gap-y-1" data-path={path}>
      {isInline ? (
        <>
          <div className="flex items-center gap-x-2">
            {control}
            {labelElement}
          </div>
          {kept}
        </>
      ) : (
        <>
          {mark ? (
            <div className="flex items-center justify-between gap-x-2">
              {labelElement}
              <span id={markId} className="flex shrink-0">
                {mark}
              </span>
            </div>
          ) : (
            labelElement
          )}
          {original && (
            <span id={originalId} className="sfs-original text-ui-fg-muted">
              {original}
            </span>
          )}
          {kept}
          {control}
        </>
      )}
      {isWarning ? (
        <Tip isWarning id={hintId}>
          {error ? (
            <>
              <TipTitle>
                {t("storefrontStudio.errors.hiddenAddress.title", about)}
              </TipTitle>{" "}
              {t("storefrontStudio.errors.hiddenAddress.text")}
            </>
          ) : (
            warning
          )}
        </Tip>
      ) : problem ? (
        <ErrorHint id={hintId}>
          {typeof problem === "string"
            ? problem
            : errorText(problem, { label: name, kind })}
        </ErrorHint>
      ) : (
        hint && (
          <span id={hintId} className="sfs-hint text-ui-fg-muted">
            {hint}
          </span>
        )
      )}
      {action}
    </div>
  )
}

/** Medusa's own `Hint` has larger letters and a filled icon. */
export const ErrorHint = ({
  id,
  children,
}: {
  id: string
  children: ReactNode
}) => (
  <span id={id} className="sfs-hint sfs-error flex items-start gap-x-1">
    <ExclamationCircle aria-hidden className="shrink-0" />
    <span>{children}</span>
  </span>
)
