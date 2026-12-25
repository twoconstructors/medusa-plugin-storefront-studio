import { useQuery } from "@tanstack/react-query"
import { QUERY_KEY } from "./entries"
import { sdk } from "./sdk"

export type Language = { code: string; name: string }

/** The languages of the store, and that of the original when it is known. */
export type Languages = { languages: Language[]; original: Language | null }

export const useLanguages = () =>
  useQuery({
    queryKey: [QUERY_KEY, "languages"],
    queryFn: () => sdk.client.fetch<Languages>("/admin/content/languages"),
    // Medusa's own settings change them without telling this query, and the
    // dashboard would keep an answer for 90 seconds.
    staleTime: 0,
  })
