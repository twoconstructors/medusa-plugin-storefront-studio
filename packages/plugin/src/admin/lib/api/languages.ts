import { useQuery } from "@tanstack/react-query"
import { languageKeys } from "./query-keys"
import { CURRENT, readFrom } from "./request"

export type Language = { code: string; name: string }

/** The languages of the store, and that of the original when it is known. */
export type Languages = { languages: Language[]; original: Language | null }

export const useLanguages = () =>
  useQuery({
    // Medusa's own settings change them without telling this query.
    ...CURRENT,
    queryKey: languageKeys.all,
    queryFn: () => readFrom<Languages>("/admin/content/languages"),
  })
