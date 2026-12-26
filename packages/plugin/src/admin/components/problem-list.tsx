import type { Ref } from "react"
import { useTranslation } from "react-i18next"
import type { DefinitionDescription } from "../../definitions"
import {
  originalPath,
  partOf,
  translationOf,
  type EditedContent,
} from "../lib/draft-parts"
import { useImageNames } from "../lib/images"
import type { Place } from "../lib/places"
import type { Problem } from "../lib/problems"
import { useContentErrorText } from "../lib/use-content-error-text"
import { useFieldName } from "../lib/use-field-name"
import { Notice } from "./notice"

/** Why the page was not published, all of it at once, with links to the fields. */
export const ProblemList = ({
  problems,
  blockTypes,
  content,
  languageName,
  inert,
  onGoTo,
  ref,
}: {
  problems: Problem[]
  blockTypes: DefinitionDescription[]
  content: EditedContent
  /** Of a language by its code, also of one that the store does not have. */
  languageName: (code: string) => string
  inert: boolean
  onGoTo: (place: Place) => void
  /** To give it the focus. */
  ref: Ref<HTMLDivElement>
}) => {
  const { t } = useTranslation()
  const textOf = useProblemText(problems, blockTypes, content, languageName)

  return (
    <Notice
      ref={ref}
      // Not an alert, which would be read again as a whole with each correction.
      role="region"
      aria-labelledby="sfs-problems"
      tabIndex={-1}
      inert={inert}
      className="sfs-problems outline-hidden"
    >
      <p id="sfs-problems" className="font-medium">
        {t("storefrontStudio.editor.problems.title", {
          count: problems.length,
        })}
      </p>
      <ul>
        {problems.map((problem, index) => {
          const { place } = problem
          return (
            <li key={index}>
              {place ? (
                <button
                  type="button"
                  className="rounded-md text-left outline-hidden focus-visible:shadow-borders-focus"
                  onClick={() => onGoTo(place)}
                >
                  {textOf(problem)}
                </button>
              ) : (
                textOf(problem)
              )}
            </li>
          )
        })}
      </ul>
    </Notice>
  )
}

/** Such as "Hero: add a heading". What is not shown here says where it is. */
function useProblemText(
  problems: Problem[],
  blockTypes: DefinitionDescription[],
  content: EditedContent,
  languageName: (code: string) => string
) {
  const { t } = useTranslation()
  const errorText = useContentErrorText(problems.map(({ error }) => error))
  const nameOf = useFieldName(blockTypes, content.blocks)
  /** The image at the place of a problem: the language's own, or the original's. */
  const imageAt = ({ place }: Problem): string =>
    place?.field?.kind === "image"
      ? translationOf(content, place.path)?.value ||
        String(partOf(content, originalPath(place.path)) ?? "")
      : ""
  const images = useImageNames(problems.map(imageAt))

  return (problem: Problem): string => {
    const { error, place, hidden } = problem
    const name = nameOf(
      place ? { name: originalPath(place.path), ...place } : { ...hidden }
    )
    if (
      place &&
      name.label !== undefined &&
      (error.code === "incomplete_group" ||
        (error.code === "required" && place.path !== "sales_channel_ids"))
    ) {
      // The text names the field.
      return errorText(error, {
        label: name.toAdd,
        kind: place.field?.kind,
        block: name.block,
      })
    }
    const locale = (place ?? hidden)?.locale
    const full = [name.full, images.nameOf(imageAt(problem))]
      .filter(Boolean)
      .join(", ")
    const where =
      locale === undefined ? full : `${full} (${languageName(locale)})`
    const kind = (place ?? hidden)?.field?.kind
    const isElsewhere =
      hidden?.locale !== undefined && error.code !== "changed_in_medusa"
    const text = isElsewhere
      ? t("storefrontStudio.editor.problems.elsewhere", {
          problem: errorText(error, { kind, isSentence: true }),
        })
      : errorText(error, { kind })
    return where ? `${where}: ${text}` : text
  }
}
