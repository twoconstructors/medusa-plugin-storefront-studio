import type { ContentError } from "../../../definitions"
import { DetailedError } from "../api/sdk"
import { useContentErrorText } from "./use-content-error-text"

/** Refused times and content, as the server lists them. */
const errorsIn = (error: unknown): ContentError[] =>
  error instanceof DetailedError && Array.isArray(error.details.errors)
    ? (error.details.errors as ContentError[])
    : []

/** How many of them are told. */
const MAX_ERRORS = 3

/** The reasons of a refused schedule, or nothing when the error has none. */
export const useScheduleErrorText = (error: unknown): string | undefined => {
  const errors = errorsIn(error).slice(0, MAX_ERRORS)
  const text = useContentErrorText(errors)
  return errors.length > 0
    ? [...new Set(errors.map((its) => text(its, { isSentence: true })))].join(" ")
    : undefined
}
