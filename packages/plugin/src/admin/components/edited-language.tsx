import { useRef, useState, type FocusEvent } from "react"
import { countTexts } from "../../definitions/translation-counts"
import { addressesInUse } from "../lib/draft/address-problems"
import { localeOf } from "../lib/draft/draft-parts"
import type { Edit } from "../lib/draft/medusa-edits"
import { nextMissing, type Place } from "../lib/draft/places"
import type { LanguageStatus } from "../lib/draft/translation-status"
import type { useEditorLanguages } from "../lib/hooks/use-editor-languages"
import type { DraftEditor } from "./draft-editor"
import { DraftFields } from "./draft-fields"
import { EditsNotice, OtherEdits, UnknownEdits } from "./edits-notice"
import { LanguageSelect, LoadLanguages } from "./language-select"
import type { Translating } from "./translation-fields"
import { TranslationSummary } from "./translation-summary"

type EditorLanguages = ReturnType<typeof useEditorLanguages>

/**
 * The language that the form of a draft is in, how far each one is, and what is left
 * to do there. `LanguageChoice` and `LanguageNotices` show their part of it.
 */
export function useEditedLanguage(
  editor: DraftEditor,
  { languages, context: { locales: codes } }: EditorLanguages
) {
  const { store, state, definition, blockTypes, unsettled } = editor
  const { content } = state
  const [chosen, setLocale] = useState<string>()
  /** The one that is translated into. It is the original's turn without one. */
  const language = languages?.languages.find(
    // Medusa's settings can remove it at any time.
    ({ code }) => code === chosen
  )
  const statuses = countTexts(content, codes, {
    type: definition,
    blockTypes,
  }).map(
    (counts): LanguageStatus => ({
      ...counts,
      is_enabled: content.translations[counts.locale]?.is_enabled ?? true,
    })
  )
  const translating: Translating | undefined = language && {
    language,
    originalName: languages?.original?.name,
    content,
    errors: editor.errors,
    edits: new Map(editor.edits.map((edit) => [edit.place.path, edit])),
    onSettle: editor.settle,
    translate: store.translate.bind(store),
  }
  const shownEdits: Edit[] = language
    ? unsettled.filter(({ locale }) => locale === language.code)
    : unsettled

  /** Where the next missing text or edit is looked for from. */
  const lastPath = useRef<string>(undefined)
  return {
    language,
    /** `undefined` for the original. */
    setLocale,
    /** Of every language of the store. */
    statuses,
    /** What the fields of the language need. Missing for the original. */
    translating,
    /** The texts to settle that were edited in Medusa: of all, or of the language. */
    shownEdits,
    /** Those of them that no language of the form has. */
    otherEdits: language
      ? []
      : unsettled.filter(({ locale }) => !codes.includes(locale)),
    /** For the element around the fields. */
    onFocusCapture: ({ target }: FocusEvent<HTMLElement>) => {
      lastPath.current =
        target.closest<HTMLElement>("[data-path]")?.dataset.path ??
        lastPath.current
    },
    missingPlace: (): Place | undefined =>
      language &&
      nextMissing(
        content,
        definition,
        blockTypes,
        language.code,
        lastPath.current
      ),
    editPlace: (): Place | undefined => {
      const last = shownEdits.findIndex(
        ({ place }) => place.path === lastPath.current
      )
      return (shownEdits[last + 1] ?? shownEdits[0])?.place
    },
  }
}

export type EditedLanguage = ReturnType<typeof useEditedLanguage>

/** In the header. Nothing in a store without other languages. */
export const LanguageChoice = ({
  editor,
  known: { query, languages },
  edited: { language, statuses, setLocale },
}: {
  editor: DraftEditor
  known: EditorLanguages
  edited: EditedLanguage
}) =>
  languages ? (
    <LanguageSelect
      languages={languages}
      status={statuses}
      refusedIn={new Set(Object.keys(editor.state.refused).map(localeOf))}
      inUseIn={addressesInUse(
        editor.errors,
        languages.languages.map(({ code }) => code)
      )}
      current={language?.code}
      onChoose={setLocale}
    />
  ) : (
    query.isError && (
      <LoadLanguages
        isLoading={query.isFetching}
        onLoad={() => void query.refetch()}
      />
    )
  )

/** Above the form: the texts to settle, and how far the language is. */
export const LanguageNotices = ({
  editor,
  known: { query, languages, nameOf },
  edited,
  isHomepage = false,
  onGoTo,
}: {
  editor: DraftEditor
  known: EditorLanguages
  edited: EditedLanguage
  isHomepage?: boolean
  onGoTo: (place: Place) => void
}) => {
  const { store, state, isInert } = editor
  const { language, statuses, shownEdits } = edited
  const status = statuses.find(({ locale }) => locale === language?.code)
  const goTo = (place: Place | undefined) => place && onGoTo(place)
  return (
    <>
      {state.entry?.medusa_edits === null && (
        <UnknownEdits inert={isInert} onRetry={() => store.readEdits()} />
      )}
      {/* Until the languages are known, it is not known where they are. */}
      {!query.isPending && shownEdits.length > 0 && (
        <EditsNotice
          edits={shownEdits}
          languages={
            language
              ? []
              : [...new Set(shownEdits.map(({ locale }) => nameOf(locale)))]
          }
          inert={isInert}
          onNext={() => goTo(edited.editPlace())}
        />
      )}
      {!query.isPending && (
        <DraftFields isReadOnly={editor.isReadOnly}>
          <OtherEdits
            edits={edited.otherEdits}
            content={state.content}
            blockTypes={editor.blockTypes}
            languageName={nameOf}
            originalName={languages?.original?.name}
            inert={isInert}
            onSettle={editor.settle}
          />
        </DraftFields>
      )}
      {language && status && (
        <TranslationSummary
          language={language}
          originalName={languages?.original?.name}
          status={status}
          isHomepage={isHomepage}
          hasBlocks={editor.definition.has_blocks !== false}
          inert={isInert}
          onNext={() => goTo(edited.missingPlace())}
        />
      )}
    </>
  )
}
