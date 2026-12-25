import type { Ref } from "react"
import { useTranslation } from "react-i18next"
import type { DefinitionDescription } from "../../definitions"
import type { EditedBlock } from "../lib/blocks"
import { originalPath } from "../lib/draft-parts"
import type { Place } from "../lib/places"
import type { Problem } from "../lib/problems"
import { useContentErrorText } from "../lib/use-content-error-text"
import { useFieldName } from "../lib/use-field-name"
import { Notice } from "./notice"

/** Why the page was not published, all of it at once, with links to the fields. */
export const ProblemList = ({
  problems,
  blockTypes,
  blocks,
  languageName,
  inert,
  onGoTo,
  ref,
}: {
  problems: Problem[]
  blockTypes: DefinitionDescription[]
  blocks: EditedBlock[]
  /** Of a language by its code, also of one that the store does not have. */
  languageName: (code: string) => string
  inert: boolean
  onGoTo: (place: Place) => void
  /** To give it the focus. */
  ref: Ref<HTMLDivElement>
}) => {
  const { t } = useTranslation()
  const textOf = useProblemText(problems, blockTypes, blocks, languageName)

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
  blocks: EditedBlock[],
  languageName: (code: string) => string
) {
  const { t } = useTranslation()
  const errorText = useContentErrorText(problems.map(({ error }) => error))
  const nameOf = useFieldName(blockTypes, blocks)

  return ({ error, place, hidden }: Problem): string => {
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
        label: name.label,
        kind: place.field?.kind,
        block: name.block,
      })
    }
    const locale = (place ?? hidden)?.locale
    const where =
      locale === undefined ? name.full : `${name.full} (${languageName(locale)})`
    const isElsewhere =
      hidden?.locale !== undefined && error.code !== "changed_in_medusa"
    const text = isElsewhere
      ? t("storefrontStudio.editor.problems.elsewhere", {
          problem: errorText(error, { isSentence: true }),
        })
      : errorText(error)
    return where ? `${where}: ${text}` : text
  }
}
