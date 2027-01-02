import { useQuery } from "@tanstack/react-query"
import { versionNoteKeys } from "./query-keys"
import { readFrom, SETTLED } from "./request"

export type PluginVersion = {
  /** The installed one. */
  version: string
  /** `null` when there is none, or when it is not known. */
  newer_version: string | null
  /** When npm said so, or `null` when it did not. */
  checked_at: string | null
}

export const usePluginVersion = () =>
  useQuery({
    ...SETTLED,
    // No change touches it, because it can ask npm.
    queryKey: versionNoteKeys.all,
    queryFn: () => readFrom<PluginVersion>("/admin/content/version"),
  })
