import { Button } from "@medusajs/ui"
import { use, useId, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import type { ContentError, DefinitionDescription } from "../../definitions"
import type { EditedBlock } from "../lib/draft/blocks"
import {
  labelFromName,
  useDefinitionTexts,
  type DefinitionGroup,
} from "../lib/texts/definitions"
import { leftoverPath, type DraftParts } from "../lib/draft/draft-parts"
import { useTypeTexts } from "../lib/texts/type-texts"
import {
  leftoversOf,
  withoutLeftover,
  type LeftoverOwner,
} from "../lib/draft/leftovers"
import { useContentErrorText } from "../lib/texts/use-content-error-text"
import { useCopy } from "../lib/hooks/use-copy"
import {
  joinParts,
  LanguagesContext,
  useReadable,
  type Part,
} from "../lib/texts/use-readable"
import { AskPrompt } from "./ask-prompt"
import { controlAt, ErrorHint } from "./form-field"

/**
 * The form of a block or of an item, or the one around them with the entry's own
 * fields. Its button or its tab names it in `aria-controls`.
 */
const FORM = ".sfs-block-fields, .sfs-item-fields, .sfs-editor-form"

const takeOutsIn = (form: Element | null | undefined): HTMLElement[] => [
  ...(form?.querySelectorAll<HTMLElement>("[data-take-out]") ?? []),
]

/**
 * What the draft has and no control can show, to copy it and to take it out. What
 * comes next then has the focus: the field's own control, another one of these, or
 * the button of the block or the item.
 */
export const KeptValue = ({
  label,
  title,
  parts,
  path,
  isAlone = false,
  onTakeOut,
}: {
  /** Of the field, for the names of the buttons. */
  label: string
  title?: string
  parts: Part[]
  /** Of the field that has a control too. */
  path?: string
  /** Without a control, so that a link leads to its button. */
  isAlone?: boolean
  /** Missing for what can only be replaced, or goes with its block. */
  onTakeOut?: () => void
}) => {
  const { t } = useTranslation()
  const { note, copy } = useCopy()
  const titleId = useId()
  const button = useRef<HTMLButtonElement>(null)
  const [isAsking, setAsking] = useState(false)
  /** Set when it is taken out, because this is gone then. */
  const findNext = useRef<() => HTMLElement | null | undefined>(undefined)

  const takeOut = () => {
    const form = button.current?.closest(FORM)
    const index = takeOutsIn(form).findIndex((one) => one === button.current)
    findNext.current = () => {
      const left = takeOutsIn(form)
      return (
        (path === undefined ? undefined : controlAt(path)) ??
        left[index] ??
        left.at(-1) ??
        document.querySelector<HTMLElement>(`[aria-controls="${form?.id}"]`)
      )
    }
    setAsking(false)
    onTakeOut?.()
  }

  return (
    <div
      role={title === undefined ? undefined : "group"}
      aria-labelledby={title === undefined ? undefined : titleId}
      className="sfs-version sfs-kept"
    >
      {title !== undefined && (
        <span id={titleId} className="txt-compact-small-plus">
          {title}
        </span>
      )}
      {parts.map(({ label, text }, index) => (
        <div key={index} className="sfs-change">
          {label !== undefined && (
            <span className="sfs-hint text-ui-fg-muted">{label}</span>
          )}
          <span className="sfs-version-text txt-compact-small">{text}</span>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        {parts.length > 0 && (
          <Button
            type="button"
            size="small"
            variant="secondary"
            aria-label={t("storefrontStudio.editor.changes.copyOne", {
              name: label,
            })}
            onClick={() =>
              void copy(
                joinParts(parts),
                t("storefrontStudio.editor.changes.copied", { name: label })
              )
            }
          >
            {t("storefrontStudio.editor.changes.copy")}
          </Button>
        )}
        {onTakeOut && (
          <Button
            ref={button}
            type="button"
            size="small"
            variant="secondary"
            data-take-out
            data-control={isAlone || undefined}
            aria-label={t("storefrontStudio.editor.kept.takeOutLabel", {
              label,
            })}
            onClick={() => setAsking(true)}
          >
            {t("storefrontStudio.editor.kept.takeOut")}
          </Button>
        )}
        <span role="status" className="sfs-hint text-ui-fg-muted">
          {note}
        </span>
      </div>
      {isAsking && (
        <AskPrompt
          title={t("storefrontStudio.editor.kept.confirm.title")}
          text={t("storefrontStudio.editor.kept.confirm.text", { label })}
          cancel={t("storefrontStudio.dialog.cancel")}
          action={t("storefrontStudio.editor.kept.takeOut")}
          focusAfter={() => findNext.current?.() ?? button.current}
          onCancel={() => setAsking(false)}
          onConfirm={takeOut}
        />
      )}
    </div>
  )
}

/** The value of a field that is there, but is one of another kind now. */
export const MisfitValue = ({
  label,
  value,
  path,
  onTakeOut,
}: {
  label: string
  value: unknown
  path: string
  onTakeOut?: () => void
}) => {
  const { t } = useTranslation()
  const { textOf } = useReadable([value])
  return (
    <KeptValue
      label={label}
      title={t("storefrontStudio.editor.kept.now")}
      parts={[{ text: textOf(value) }]}
      path={path}
      onTakeOut={onTakeOut}
    />
  )
}

/**
 * Below the fields of a block, an item or the entry itself: what it has in fields that are gone, and
 * the translations that no language shows.
 */
export const Leftovers = ({
  group,
  owner,
  definition,
  pathOf,
  errors,
  onChange,
}: {
  /** Of what the definition is of, or is in. */
  group: DefinitionGroup
  owner: LeftoverOwner
  definition: DefinitionDescription
  pathOf: (name: string) => string
  /** By path, why they stop a publish. A field that is gone does not. */
  errors: Record<string, ContentError>
  onChange: (parts: DraftParts) => void
}) => {
  const { t } = useTranslation()
  const { fieldLabelOf } = useDefinitionTexts(group)
  const { locales, nameOf } = use(LanguagesContext)
  const errorText = useContentErrorText([])
  const leftovers = leftoversOf(owner, definition, locales)
  const { textOf } = useReadable(leftovers)
  const id = useId()

  return leftovers.map((leftover) => {
    const { name, field, value, texts } = leftover
    const path = leftoverPath(pathOf(name))
    const label = field
      ? fieldLabelOf(definition.type, field)
      : labelFromName(name)
    const original = textOf(value)
    const translated = texts
      .filter(({ text }) => text.trim() !== "")
      .map(({ locale, text }) => ({
        label: nameOf(locale),
        text: textOf(text),
      }))
    const error = errors[path]
    const partId = `${id}-${name}`
    return (
      <div
        key={name}
        role="group"
        aria-labelledby={`${partId}-label`}
        aria-describedby={`${partId}-why`}
        className="sfs-field sfs-edit"
        data-path={path}
      >
        <span id={`${partId}-label`} className="txt-compact-small-plus">
          {label}
        </span>
        <KeptValue
          label={label}
          parts={[
            ...(original === ""
              ? []
              : [
                  {
                    ...(translated.length > 0 && {
                      label: t("storefrontStudio.editor.kept.original"),
                    }),
                    text: original,
                  },
                ]),
            ...translated,
          ]}
          isAlone
          onTakeOut={() => onChange(withoutLeftover(leftover, pathOf(name)))}
        />
        {error ? (
          <ErrorHint id={`${partId}-why`}>{errorText(error)}</ErrorHint>
        ) : (
          <span id={`${partId}-why`} className="sfs-hint text-ui-fg-muted">
            {t(`storefrontStudio.editor.kept.${field ? "unused" : "gone"}`)}
          </span>
        )}
      </div>
    )
  })
}

/** In place of the fields of a block whose type is gone. */
export const UnknownBlock = ({
  block,
  name,
}: {
  block: EditedBlock
  name: string
}) => {
  const { t } = useTranslation()
  const about = useTypeTexts()
  const parts = useReadable([block.fields, block.translations]).partsOf(block)
  return (
    <>
      <span className="sfs-hint text-ui-fg-muted">
        {t("storefrontStudio.editor.blocks.goneText", about)}
      </span>
      {parts.length > 0 && (
        <KeptValue
          label={name}
          title={t("storefrontStudio.editor.kept.now")}
          parts={parts}
        />
      )}
    </>
  )
}
