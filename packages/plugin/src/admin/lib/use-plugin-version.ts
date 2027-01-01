import { useQuery } from "@tanstack/react-query"
import { QUERY_KEY } from "./entries"
import { sdk } from "./sdk"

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
    queryKey: [QUERY_KEY, "version"],
    queryFn: () => sdk.client.fetch<PluginVersion>("/admin/content/version"),
    // Without a connection, an error now and not a wait until there is one.
    networkMode: "always",
  })
