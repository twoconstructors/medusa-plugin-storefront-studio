import type { ContentError } from "../../definitions"
import { partOf, translationPath, type EditedContent } from "./draft-parts"
import type { Problem } from "./problems"

/** The path of the address in a language, or of the original's without one. */
const addressPath = (locale: string | undefined): string =>
  locale === undefined ? "slug" : translationPath("slug", locale)

/** What the publish would refuse. A `hidden_address` can be published all the same. */
const isWrong = (error: ContentError | undefined): error is ContentError =>
  error !== undefined && error.code !== "hidden_address"

/**
 * What is wrong with the addresses in the languages that the form does not show, told
 * while editing. The list of the last publish has some of them already.
 */
export function addressesElsewhere({
  content,
  errors,
  listed,
  codes,
  shown,
}: {
  content: EditedContent
  /** By path. */
  errors: Record<string, ContentError>
  listed: Problem[]
  codes: string[]
  /** The language of the form. Missing for the original. */
  shown: string | undefined
}): Problem[] {
  const original = errors[addressPath(undefined)]
  return [undefined, ...codes].flatMap((locale) => {
    const path = addressPath(locale)
    const error = errors[path]
    const isSameAsOriginal =
      locale !== undefined && partOf(content, path) === "" && isWrong(original)
    return locale === shown ||
      !isWrong(error) ||
      isSameAsOriginal ||
      listed.some(({ place }) => place?.path === path)
      ? []
      : [{ error, place: { path, ...(locale !== undefined && { locale }) } }]
  })
}

/** The languages whose address something else has. `undefined` stands for the original. */
export const addressesInUse = (
  errors: Record<string, ContentError>,
  codes: string[]
): ReadonlySet<string | undefined> =>
  new Set(
    [undefined, ...codes].filter(
      (locale) => errors[addressPath(locale)]?.code === "slug_in_use"
    )
  )
