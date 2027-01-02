import type { Ref } from "react"
import { useTranslation } from "react-i18next"
import type { DefinitionDescription } from "../../definitions"
import {
  localeOf,
  originalPath,
  partOf,
  translationOf,
  type EditedContent,
} from "../lib/draft/draft-parts"
import { useImageNames } from "../lib/api/images"
import type { Place } from "../lib/draft/places"
import type { Problem } from "../lib/draft/problems"
import { useReferenceNames } from "../lib/api/products"
import { idsIn, type ReferenceKind } from "../lib/references"
import { useContentErrorText } from "../lib/texts/use-content-error-text"
import { useFieldName } from "../lib/texts/use-field-name"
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
  const nameOf = useFieldName(blockTypes, content)
  /** The image at the place of a problem: the language's own, or the original's. */
  const imageAt = ({ place }: Problem): string =>
    place?.field?.kind === "image"
      ? translationOf(content, place.path)?.value ||
        // From when the field was of another kind, it can have anything.
        (idsIn(partOf(content, originalPath(place.path)))[0] ?? "")
      : ""
  const images = useImageNames(problems.map(imageAt))
  /** Those of the field that it is about: one of its products, or its collection. */
  const idsOf = (kind: ReferenceKind, { error, place }: Problem): string[] => {
    // What does not fit is no id.
    if (place?.field?.kind !== kind || !error.code.startsWith("unknown_")) {
      return []
    }
    return place.product === undefined
      ? idsIn(partOf(content, place.path))
      : [place.product]
  }
  const products = useReferenceNames(
    "products",
    problems.flatMap((problem) => idsOf("products", problem))
  )
  const collections = useReferenceNames(
    "collection",
    problems.flatMap((problem) => idsOf("collection", problem))
  )
  /** The product or the collection that does not exist any more. */
  const referenceAt = (problem: Problem): string | undefined => {
    const { place } = problem
    const [collection] = idsOf("collection", problem)
    return place?.product !== undefined
      ? products.textOf(place.product)
      : collection && collections.textOf(collection)
  }

  return (problem: Problem): string => {
    const { error, place, hidden } = problem
    const name = nameOf(
      place
        ? // A place in a block has a field, or is all of the block.
          { ...(!place.block && { name: originalPath(place.path) }), ...place }
        : { ...hidden }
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
        block: name.owner,
      })
    }
    const locale =
      place?.shownAt === undefined
        ? (place ?? hidden)?.locale
        : localeOf(place.path)
    const full = [
      name.full,
      images.nameOf(imageAt(problem)),
      referenceAt(problem),
    ]
      .filter(Boolean)
      .join(", ")
    const where =
      locale === undefined ? full : `${full} (${languageName(locale)})`
    const kind =
      // That of several is for the field, which does not say which one it is.
      place?.product === undefined ? (place ?? hidden)?.field?.kind : undefined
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
