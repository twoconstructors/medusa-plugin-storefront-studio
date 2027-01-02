import type { ContextType } from "react"
import { useLanguages } from "../api/languages"
import { withShortNames } from "../texts/short-names"
import type { LanguagesContext } from "../texts/use-readable"

/** The store's languages for the form of a draft, and what to call them there. */
export function useEditorLanguages() {
  const query = useLanguages()
  const languages = query.data && withShortNames(query.data)
  /** Also of the original's, in which Medusa can have texts too. */
  const nameOf = (code: string): string =>
    [...(languages?.languages ?? []), languages?.original].find(
      (language) => language?.code === code
    )?.name ?? code
  const context: ContextType<typeof LanguagesContext> = {
    locales: languages?.languages.map(({ code }) => code) ?? [],
    state: languages ? "known" : query.isError ? "failed" : "loading",
    original: languages?.original ?? null,
    nameOf,
  }
  return { query, languages, nameOf, context }
}
