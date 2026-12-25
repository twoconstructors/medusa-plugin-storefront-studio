import { Check } from "@medusajs/icons"
import { Badge, Button, Text } from "@medusajs/ui"
import { useState, type ReactNode } from "react"
import { flushSync } from "react-dom"
import { useTranslation } from "react-i18next"
import type {
  ContentError,
  DefinitionDescription,
  FieldKind,
  FieldValue,
  TranslatedText,
} from "../../definitions"
import { textState } from "../../definitions/translation-counts"
import { useDefinitionTexts, type DefinitionGroup } from "../lib/definitions"
import {
  partOf,
  translationOf,
  translationPath,
  type EditedContent,
} from "../lib/draft-parts"
import type { Language } from "../lib/languages"
import { plainTextOf } from "../lib/plain-rich-text"
import { useOriginalText } from "../lib/use-original-text"
import { FieldControl, rowsIn } from "./definition-fields"
import { focusField, FormField } from "./form-field"

/** What the form of a language has to know. */
export type Translating = {
  language: Language
  /** What to call the language of the original, if that is known. */
  originalName: string | undefined
  content: EditedContent
  /** By path, why the server refused a translation or could not publish it. */
  errors: Record<string, ContentError>
  /** As `DraftStore` has it. */
  translate: (path: string, value: string) => void
}

/** Those fields of a content type or a block that are translated. */
export const TranslationFields = ({
  group,
  definition,
  pathOf,
  translating,
  hints = {},
  isCounted,
}: {
  group: DefinitionGroup
  definition: DefinitionDescription
  /** Of the original of a field, by the field's name. */
  pathOf: (name: string) => string
  translating: Translating
  /** By the field's name. */
  hints?: Record<string, string>
  isCounted?: boolean
}) => {
  const { fieldLabelOf } = useDefinitionTexts(group)
  return (
    definition.fields
      // An image has no control yet.
      .filter(({ kind, translatable }) => translatable && kind !== "image")
      .map((field) => (
        <TranslationField
          key={field.name}
          label={fieldLabelOf(definition.type, field)}
          kind={field.kind}
          rows={rowsIn(group)}
          originalPath={pathOf(field.name)}
          translating={translating}
          hint={hints[field.name]}
          isCounted={isCounted}
        />
      ))
  )
}

/**
 * A translation, with its original above it, and how it is: translated, missing
 * or out of date. A link has no such mark. It is the same as in the original until
 * someone changes it.
 */
export const TranslationField = ({
  label,
  kind,
  rows = 2,
  originalPath,
  translating: { language, originalName, content, errors, translate },
  hint,
  isCounted = true,
}: {
  label: string
  kind: FieldKind
  /** For a `textarea`. */
  rows?: number
  originalPath: string
  translating: Translating
  hint?: string
  /** Not in a block that the language does not show, which needs none. */
  isCounted?: boolean
}) => {
  const { t } = useTranslation()
  const originalText = useOriginalText(originalName)
  const path = translationPath(originalPath, language.code)
  const original = partOf(content, originalPath) as FieldValue | null
  const translation = translationOf(content, path)
  const isLink = kind === "link"
  const state =
    isCounted && !isLink ? textState(original ?? "", translation) : undefined

  /** Stays so when it is emptied, because it may be typed anew. */
  const [isChanging, setChanging] = useState(translation !== undefined)
  // One that was changed only in Medusa has an error, which its field shows.
  if (isLink && !translation && !isChanging && !errors[path]) {
    return (
      <SameLink
        label={label}
        text={
          original
            ? originalText("same", { link: String(original) })
            : originalText("noLink")
        }
        onChange={() => {
          // Its field has to be there to get the focus.
          flushSync(() => setChanging(true))
          focusField(path)
        }}
      />
    )
  }

  return (
    <FormField
      label={label}
      kind={kind}
      path={path}
      error={errors[path]}
      hint={isLink ? originalText("linkHint") : hint}
      mark={state && <Mark state={state} />}
      original={
        <OriginalText
          kind={kind}
          original={String(original ?? "")}
          translation={state === "outdated" ? translation : undefined}
          originalText={originalText}
        />
      }
      action={
        state === "outdated" && (
          <Button
            type="button"
            size="small"
            variant="secondary"
            className="sfs-still-correct"
            aria-label={t("storefrontStudio.editor.translate.stillCorrectLabel", {
              label,
            })}
            onClick={() => {
              translate(path, translation?.value ?? "")
              // The button is gone in a moment.
              focusField(path)
            }}
          >
            <Check aria-hidden />
            {t("storefrontStudio.editor.translate.stillCorrect")}
          </Button>
        )
      }
    >
      {(control) => (
        <FieldControl
          {...control}
          kind={kind}
          label={label}
          rows={rows}
          value={translation?.value}
          onChange={(value) => {
            setChanging(true)
            translate(path, String(value))
          }}
        />
      )}
    </FormField>
  )
}

const Mark = ({ state }: { state: "ready" | "missing" | "outdated" }) => {
  const { t } = useTranslation()
  const text = t(`storefrontStudio.editor.translate.${state}`)
  return state === "ready" ? (
    <span className="sfs-hint text-ui-fg-muted">{text}</span>
  ) : (
    <Badge size="2xsmall" color="orange" className="sfs-translations-badge">
      {text}
    </Badge>
  )
}

/** The original, and for a translation that is out of date the old wording. */
const OriginalText = ({
  kind,
  original,
  translation,
  originalText,
}: {
  kind: FieldKind
  original: string
  translation: TranslatedText | undefined
  originalText: ReturnType<typeof useOriginalText>
}): ReactNode => {
  const { t } = useTranslation()
  const plain = (value: string) =>
    kind === "rich_text" ? plainTextOf(value) : value
  const text = plain(original)
  if (text.trim() === "") {
    return originalText("empty")
  }
  const current = originalText("text", { text })
  if (!translation) {
    return current
  }
  const old = plain(translation.original)
  const was =
    old.trim() === "" ? "wasEmpty" : old === text ? "reformatted" : "was"
  return `${current} ${t(`storefrontStudio.editor.translate.${was}`, { text: old })}`
}

const SameLink = ({
  label,
  text,
  onChange,
}: {
  label: string
  text: string
  onChange: () => void
}) => {
  const { t } = useTranslation()
  return (
    <div className="flex items-center gap-x-2">
      <div className="sfs-same-link">
        <Text size="small" leading="compact" weight="plus">
          {label}
        </Text>
        <span className="sfs-original text-ui-fg-muted">{text}</span>
      </div>
      <Button
        type="button"
        size="small"
        variant="secondary"
        className="shrink-0"
        aria-label={t("storefrontStudio.editor.translate.changeLabel", {
          label,
        })}
        onClick={onChange}
      >
        {t("storefrontStudio.editor.translate.change")}
      </Button>
    </div>
  )
}
