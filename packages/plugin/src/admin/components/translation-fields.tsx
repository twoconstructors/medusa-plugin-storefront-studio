import { Check } from "@medusajs/icons"
import { Badge, Button, Text } from "@medusajs/ui"
import { Fragment, useState, type ReactNode } from "react"
import { flushSync } from "react-dom"
import { useTranslation } from "react-i18next"
import type {
  ContentError,
  DefinitionDescription,
  FieldDescription,
  FieldKind,
  FieldValue,
  TranslatedText,
} from "../../definitions"
import { textState, type TextCounts } from "../../definitions/translation-counts"
import { useDefinitionTexts, type DefinitionGroup } from "../lib/texts/definitions"
import {
  partOf,
  translationOf,
  translationPath,
  type EditedContent,
} from "../lib/draft/draft-parts"
import { useHasTargets } from "../lib/draft/edited-type"
import { useImageNames } from "../lib/api/images"
import type { Language } from "../lib/api/languages"
import { useLinkTargets } from "../lib/api/link-targets"
import type { Edit } from "../lib/draft/medusa-edits"
import { isUnshowable } from "../lib/draft/misfits"
import { plainTextOf } from "../lib/draft/plain-rich-text"
import { useOriginalText } from "../lib/texts/use-original-text"
import { useReadable } from "../lib/texts/use-readable"
import { FieldControl, rowsIn } from "./definition-fields"
import { EditChoice, TwoVersions, type SettleEdit } from "./edit-choice"
import { focusField, FormField } from "./form-field"
import { ImageField } from "./image-field"
import { MisfitValue } from "./kept-value"
import { Needs } from "./language-select"

/** What the form of a language has to know. */
export type Translating = {
  language: Language
  /** What to call the language of the original, if that is known. */
  originalName: string | undefined
  content: EditedContent
  /** By path, why the server refused a translation or could not publish it. */
  errors: Record<string, ContentError>
  /** By path, the texts that were edited in Medusa, also those that are settled. */
  edits: ReadonlyMap<string, Edit>
  onSettle: SettleEdit
  /** As `DraftStore` has it. */
  translate: (
    path: string,
    value: string,
    replaces?: string,
    isTyped?: boolean
  ) => void
}

/** All that the check of a translated kind has to know beside the kind. */
const FIELD = { name: "", label: "", required: false, translatable: true }

const isUnsettled = (edit: Edit | undefined): edit is Edit =>
  edit !== undefined && !edit.isSettled

/**
 * What is left to do in a closed block or item: to settle a text that was edited in
 * Medusa, or to translate some.
 */
export const LeftToDo = ({
  translating: { language, edits },
  ownerKey,
  status,
}: {
  translating: Translating
  /** Of the block or the item. */
  ownerKey: string
  /** How far its texts are translated. */
  status: TextCounts
}) => {
  const hasVersions = [...edits.values()].some(
    (edit) =>
      isUnsettled(edit) &&
      edit.locale === language.code &&
      [edit.place.block?.key, edit.place.item?.key].includes(ownerKey)
  )
  return hasVersions ? <TwoVersions /> : <Needs {...status} />
}

/** Those fields of a content type, a block or an item that are translated. */
export const TranslationFields = ({
  group,
  definition,
  pathOf,
  translating,
  labels = {},
  hints = {},
  rows = rowsIn(group),
  isCounted,
  listOf,
}: {
  group: DefinitionGroup
  definition: DefinitionDescription
  /** Of the original of a field, by the field's name. */
  pathOf: (name: string) => string
  translating: Translating
  /** By the field's name, where its own label is not enough or says too much. */
  labels?: Record<string, string>
  /** By the field's name. */
  hints?: Record<string, string>
  /** How high a longer text is when it is empty. */
  rows?: number
  isCounted?: boolean
  /** The form of a list, which an item never has. */
  listOf?: (field: FieldDescription) => ReactNode
}) => {
  const { fieldLabelOf } = useDefinitionTexts(group)
  const hasTargets = useHasTargets(group)
  return definition.fields.map((field) => {
    if (field.kind === "list") {
      return <Fragment key={field.name}>{listOf?.(field)}</Fragment>
    }
    return (
      field.translatable && (
        <TranslationField
          key={field.name}
          label={labels[field.name] ?? fieldLabelOf(definition.type, field)}
          kind={field.kind}
          rows={rows}
          originalPath={pathOf(field.name)}
          translating={translating}
          hint={hints[field.name]}
          isPlain={group === "content_types"}
          isCounted={isCounted}
          hasTargets={hasTargets}
        />
      )
    )
  })
}

/**
 * A translation, with its original above it, and how it is: translated, missing
 * or out of date. A link and an image have no such mark. They are the same as in
 * the original until someone changes them. A text that was edited in Medusa has to
 * be settled first.
 */
export const TranslationField = ({
  label,
  kind,
  rows = 2,
  originalPath,
  translating: {
    language,
    originalName,
    content,
    errors,
    edits,
    onSettle,
    translate,
  },
  hint,
  isCounted = true,
  hasTargets,
  isPlain = false,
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
  /** For a `link`, whether a page or a product can be chosen for it. */
  hasTargets?: boolean
  /** Whether an image that is the original's has one line, as a link has. */
  isPlain?: boolean
}) => {
  const { t } = useTranslation()
  const originalText = useOriginalText(originalName)
  const path = translationPath(originalPath, language.code)
  const original = partOf(content, originalPath) as FieldValue | null
  const { textOf } = useReadable(typeof original === "string" ? [] : [original])
  /** Of another kind only when its definition changed, and no image then. */
  const shownOriginal =
    typeof original === "string"
      ? original
      : kind === "image"
        ? ""
        : textOf(original)
  const translation = translationOf(content, path)
  const isBroken = isUnshowable({ ...FIELD, kind }, translation?.value)
  const isLink = kind === "link"
  const isImage = kind === "image"
  const links = useLinkTargets(isLink ? [shownOriginal] : [])
  const state =
    isCounted && !isLink && !isImage
      ? textState(original ?? "", translation)
      : undefined

  /** Stays so when it is emptied, because it may be typed anew. */
  const [isChanging, setChanging] = useState(translation !== undefined)
  const edit = edits.get(path)
  /**
   * Set while the field has the focus: an edit can be found out by any save, and
   * must not take the field away then. `settled` is the text in Medusa that was
   * settled before. Whoever goes on from there replaces it knowingly, but not
   * whoever only comes across the same text while typing.
   */
  const [typing, setTyping] = useState<{ settled: string | undefined }>()
  /** While the library is open over an image, or the drawer over a link. */
  const [isPicking, setPicking] = useState(false)
  const originalOf = (translation?: TranslatedText) => (
    <OriginalText
      kind={kind}
      original={shownOriginal}
      translation={translation}
      originalText={originalText}
    />
  )
  if (isUnsettled(edit) && !typing && !isPicking) {
    return (
      <EditChoice
        label={label}
        kind={kind}
        edit={edit}
        original={originalOf()}
        originalLink={shownOriginal}
        originalName={originalName}
        onSettle={onSettle}
      />
    )
  }
  if (isImage) {
    const own = translation?.value ?? ""
    const shown = own || shownOriginal
    const isSame = own === "" && shown !== ""
    return (
      <FormField
        label={label}
        kind={kind}
        path={path}
        error={errors[path]}
        hint={own === "" ? undefined : originalText("imageHint")}
        original={isSame ? undefined : originalOf()}
      >
        {(control) => (
          <ImageField
            {...control}
            label={label}
            value={shown}
            same={isSame ? originalText("sameImage") : undefined}
            isPlain={isPlain}
            hint={hint}
            locale={language.code}
            onPicking={setPicking}
            onChange={(value) =>
              translate(path, value, edit?.isSettled ? edit.medusa : undefined)
            }
          />
        )}
      </FormField>
    )
  }
  // One with an error has a field that shows it.
  if (isLink && !translation && !isChanging && !errors[path]) {
    return (
      <SameLink
        path={path}
        label={label}
        text={
          shownOriginal
            ? originalText("same", { link: links.textOf(shownOriginal) })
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
      mark={
        isUnsettled(edit) ? <TwoVersions /> : state && <Mark state={state} />
      }
      original={originalOf(state === "outdated" ? translation : undefined)}
      kept={
        isBroken && (
          <MisfitValue
            label={label}
            value={translation?.value}
            path={path}
            onTakeOut={() => translate(path, "")}
          />
        )
      }
      action={
        // What does not fit is not correct either.
        !isBroken && state === "outdated" && (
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
        <div
          onFocus={() =>
            // Not again when it moves inside, such as to a button of a rich text.
            setTyping(
              (current) =>
                current ?? {
                  settled: edit?.isSettled ? edit.medusa : undefined,
                }
            )
          }
          onBlur={({ currentTarget, relatedTarget }) => {
            // The form of a link in a rich text is elsewhere in the document.
            const isStillIn =
              currentTarget.contains(relatedTarget) ||
              relatedTarget?.closest(".sfs-link-form") != null
            if (!isStillIn) {
              setTyping(undefined)
            }
          }}
        >
          <FieldControl
            {...control}
            kind={kind}
            label={label}
            rows={rows}
            error={errors[path]}
            hasTargets={hasTargets}
            // What shows in its place as long as it is empty.
            placeholder={
              kind === "text" || kind === "textarea" ? shownOriginal : undefined
            }
            onPicking={setPicking}
            value={isBroken ? undefined : translation?.value}
            onChange={(value, isTyped) => {
              setChanging(true)
              // What is chosen in a drawer replaces it knowingly, as an image does.
              const settled = isTyped ? typing?.settled : edit?.medusa
              translate(
                path,
                String(value),
                edit?.isSettled && edit.medusa === settled
                  ? edit.medusa
                  : undefined,
                isTyped
              )
            }}
          />
        </div>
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
export const OriginalText = ({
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
  const { textOf } = useImageNames(kind === "image" ? [original] : [])
  const links = useLinkTargets(kind === "link" ? [original] : [])
  const plain = (value: string) =>
    kind === "rich_text"
      ? plainTextOf(value)
      : kind === "image" && value !== ""
        ? textOf(value)
        : kind === "link"
          ? links.textOf(value)
          : value
  const text = plain(original)
  if (text.trim() === "") {
    return originalText(kind === "image" ? "noImage" : "empty")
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
  path,
  label,
  text,
  onChange,
}: {
  path: string
  label: string
  text: string
  onChange: () => void
}) => {
  const { t } = useTranslation()
  return (
    <div className="flex items-center gap-x-2" data-path={path}>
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
