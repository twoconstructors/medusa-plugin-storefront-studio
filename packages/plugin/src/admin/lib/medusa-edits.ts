import type { DefinitionDescription } from "../../definitions"
import { storedText } from "../../definitions/fields"
import { ownPath, translationOf, type EditedContent } from "./draft-parts"
import { placesOf, translatedPlaces, type Place } from "./places"

/**
 * A live text that was edited in Medusa's own screen, as an entry of the admin
 * API has it. An empty text is one that is missing.
 */
export type MedusaEdit = {
  path: string
  locale: string
  published: string
  medusa: string
}

/** The same with its place in the editor, and beside what the draft has there. */
export type Edit = Omit<MedusaEdit, "path"> & {
  place: Place
  /** `""` without a translation. */
  draft: string
  /**
   * Medusa's text as the draft would store it. Missing when it does not pass the
   * field's check.
   */
  usable?: string
  /** Whether a publish accepts it, as the server's `compareTexts` decides that. */
  isSettled: boolean
}

/**
 * The edits in the order of the form: first those in the languages that can be
 * chosen, and then those in others, which refuse a publish too. The texts of a
 * block that was removed go with it, so nothing is left to choose there.
 */
export function editsOf(
  edits: MedusaEdit[],
  content: EditedContent,
  definition: DefinitionDescription,
  blockTypes: DefinitionDescription[],
  /** The codes of the languages that can be chosen. */
  locales: string[]
): Edit[] {
  if (edits.length === 0) {
    return []
  }
  const byPath = new Map(
    edits.map((edit) => [ownPath(edit.path, content.blocks), edit])
  )
  const others = new Set(
    edits.map(({ locale }) => locale).filter((code) => !locales.includes(code))
  )
  const places = placesOf(content, definition, blockTypes, { withImages: true })
  return [...locales, ...[...others].sort()]
    .flatMap((locale) => translatedPlaces(places, locale))
    .flatMap((place): Edit[] => {
      const edit = byPath.get(place.path)
      if (!edit) {
        return []
      }
      const { locale, published, medusa } = edit
      const translation = translationOf(content, place.path)
      const draft = translation?.value ?? ""
      const usable = storedText(place.field?.kind ?? "text", medusa)
      return [
        {
          place,
          locale,
          published,
          medusa,
          draft,
          ...(usable !== undefined && { usable }),
          isSettled:
            draft === medusa ||
            draft === usable ||
            translation?.replaces === medusa,
        },
      ]
    })
}
